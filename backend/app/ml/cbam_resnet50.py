"""Stage-2 CBAM-ResNet50 architecture and Weighted Focal Loss (lazy-importing TensorFlow)."""

from __future__ import annotations

from typing import Any

import numpy as np


_CUSTOM_OBJECTS: dict[str, Any] | None = None


def get_caffe_preprocess_weights() -> tuple[np.ndarray, np.ndarray]:
    """Return Conv2D (1,1,3,3) kernel and (3,) bias converting [0, 1] RGB to Caffe BGR."""
    kernel = np.zeros((1, 1, 3, 3), dtype=np.float32)
    kernel[0, 0, 2, 0] = 255.0
    kernel[0, 0, 1, 1] = 255.0
    kernel[0, 0, 0, 2] = 255.0
    bias = np.array([-103.939, -116.779, -123.68], dtype=np.float32)
    return kernel, bias


def get_custom_objects() -> dict[str, Any]:
    """Return Keras custom objects needed to deserialize saved CBAM-ResNet50 models."""
    global _CUSTOM_OBJECTS
    if _CUSTOM_OBJECTS is not None:
        return _CUSTOM_OBJECTS

    import tensorflow as tf

    @tf.keras.utils.register_keras_serializable(package="waterlogging")
    class ChannelMeanMaxPool(tf.keras.layers.Layer):
        """Compute channel-wise mean and max maps for CBAM Spatial Attention without Lambda layers."""

        def call(self, inputs: tf.Tensor) -> tf.Tensor:
            avg_pool = tf.reduce_mean(inputs, axis=-1, keepdims=True)
            max_pool = tf.reduce_max(inputs, axis=-1, keepdims=True)
            return tf.concat([avg_pool, max_pool], axis=-1)

        def get_config(self) -> dict[str, Any]:
            return super().get_config()

    _CUSTOM_OBJECTS = {
        "ChannelMeanMaxPool": ChannelMeanMaxPool,
        "weighted_focal_loss": weighted_focal_loss,
    }
    return _CUSTOM_OBJECTS


def weighted_focal_loss(
    alpha: list[float] | tuple[float, ...] = (0.15, 0.25, 0.30, 0.30),
    gamma: float = 2.0,
):
    """Multi-class weighted focal loss L = -alpha_c * (1 - p_t)^gamma * log(p_t)."""
    import tensorflow as tf

    alpha_tensor = tf.constant(list(alpha), dtype=tf.float32)

    def loss_fn(y_true: tf.Tensor, y_pred: tf.Tensor) -> tf.Tensor:
        y_true_f = tf.cast(y_true, tf.float32)
        y_pred_c = tf.clip_by_value(tf.cast(y_pred, tf.float32), 1e-7, 1.0 - 1e-7)
        ce = -y_true_f * tf.math.log(y_pred_c)
        modulating = tf.pow(1.0 - y_pred_c, gamma)
        weights = tf.reduce_sum(y_true_f * alpha_tensor, axis=-1, keepdims=True)
        return tf.reduce_mean(tf.reduce_sum(weights * modulating * ce, axis=-1))

    return loss_fn


def _attach_cbam_block(feature_map: Any, ratio: int = 8) -> Any:
    """Attach Channel Attention Module (CAM) + Spatial Attention Module (SAM) to feature map."""
    import tensorflow as tf

    custom = get_custom_objects()
    ChannelMeanMaxPool = custom["ChannelMeanMaxPool"]

    channels = int(feature_map.shape[-1])
    hidden = max(1, channels // ratio)

    # Channel Attention Module (CAM)
    shared_mlp_1 = tf.keras.layers.Dense(hidden, activation="relu", name="cbam_cam_fc1")
    shared_mlp_2 = tf.keras.layers.Dense(channels, name="cbam_cam_fc2")

    avg_vec = tf.keras.layers.GlobalAveragePooling2D(keepdims=True, name="cbam_cam_gap")(feature_map)
    max_vec = tf.keras.layers.GlobalMaxPooling2D(keepdims=True, name="cbam_cam_gmp")(feature_map)

    avg_out = shared_mlp_2(shared_mlp_1(avg_vec))
    max_out = shared_mlp_2(shared_mlp_1(max_vec))
    cam_weights = tf.keras.layers.Activation("sigmoid", name="cbam_cam_sigmoid")(
        tf.keras.layers.Add(name="cbam_cam_add")([avg_out, max_out])
    )
    channel_refined = tf.keras.layers.Multiply(name="cbam_channel_mul")([feature_map, cam_weights])

    # Spatial Attention Module (SAM)
    spatial_stats = ChannelMeanMaxPool(name="cbam_sam_pool")(channel_refined)
    sam_weights = tf.keras.layers.Conv2D(
        filters=1,
        kernel_size=7,
        padding="same",
        activation="sigmoid",
        name="cbam_sam_conv7x7",
    )(spatial_stats)
    return tf.keras.layers.Multiply(name="cbam_spatial_mul")([channel_refined, sam_weights])


def build_cbam_resnet50(
    num_classes: int = 4,
    input_shape: tuple[int, int, int] = (224, 224, 3),
    weights: str | None = "imagenet",
):
    """Build ResNet50 backbone with CBAM attention head for 4-class severity classification."""
    import tensorflow as tf

    inputs = tf.keras.Input(shape=input_shape, name="input")
    preproc = tf.keras.layers.Conv2D(
        3, 1, use_bias=True, trainable=False, name="resnet50_caffe_preprocess"
    )
    x = preproc(inputs)
    preproc.set_weights(list(get_caffe_preprocess_weights()))
    backbone = tf.keras.applications.ResNet50(
        include_top=False,
        weights=weights,
        input_shape=input_shape,
    )
    backbone.trainable = False

    features = backbone(x)
    refined = _attach_cbam_block(features, ratio=8)
    pooled = tf.keras.layers.GlobalAveragePooling2D(name="stage2_gap")(refined)
    pooled = tf.keras.layers.Dropout(0.3, name="stage2_dropout")(pooled)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax", name="severity_probs")(pooled)
    return tf.keras.Model(inputs=inputs, outputs=outputs, name="cbam_resnet50_waterlogging")
