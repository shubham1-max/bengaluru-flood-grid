import { useEffect, useRef, useState } from "react";
import { AlertCircle, Camera, Crosshair, Navigation, X } from "lucide-react";
import { submitIncident } from "../api/client";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export default function ReportModal({
  isOpen,
  onClose,
  initialCoords,
  onRequestMapPick,
  onSubmitted,
}) {
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [lat, setLat] = useState(String(initialCoords?.lat ?? 12.9592));
  const [lon, setLon] = useState(String(initialCoords?.lon ?? 77.5738));
  const [notes, setNotes] = useState("");
  const [geoStatus, setGeoStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (initialCoords && Number.isFinite(initialCoords.lat) && Number.isFinite(initialCoords.lon)) {
      setLat(String(initialCoords.lat));
      setLon(String(initialCoords.lon));
    }
  }, [initialCoords]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    closeBtnRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, submitting]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!isOpen) {
    return null;
  }

  const handleFileChange = (event) => {
    setErrorMsg("");
    const file = event.target.files?.[0] ?? null;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl("");
    }
    if (!file) {
      setImageFile(null);
      return;
    }
    const hasValidType = ALLOWED_TYPES.has(file.type) || ALLOWED_EXT_RE.test(file.name);
    if (!hasValidType) {
      setImageFile(null);
      setErrorMsg("Select a JPG, PNG, or WebP street photograph.");
      return;
    }
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      setImageFile(null);
      setErrorMsg("Image file must be non-empty and under 10 MB.");
      return;
    }
    setImageFile(file);
    if (typeof URL.createObjectURL === "function") {
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleUseBrowserGps = () => {
    setErrorMsg("");
    if (!navigator.geolocation) {
      setGeoStatus("Browser GPS is unavailable. Enter coordinates or pick a point on the map.");
      return;
    }
    setGeoStatus("Requesting GPS fix...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(position.coords.latitude.toFixed(6));
        setLon(position.coords.longitude.toFixed(6));
        setGeoStatus("GPS coordinates populated.");
      },
      () => {
        setGeoStatus("GPS permission denied or timed out. Use map pin or manual coordinates.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg("");

    if (!imageFile) {
      setErrorMsg("Please attach a street photograph before submitting.");
      return;
    }

    const parsedLat = Number(lat);
    const parsedLon = Number(lon);
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      setErrorMsg("Latitude must be a valid number between -90 and 90.");
      return;
    }
    if (!Number.isFinite(parsedLon) || parsedLon < -180 || parsedLon > 180) {
      setErrorMsg("Longitude must be a valid number between -180 and 180.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitIncident({
        imageFile,
        lat: parsedLat,
        lon: parsedLon,
        notes,
      });
      setImageFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl("");
      }
      setNotes("");
      setGeoStatus("");
      onSubmitted?.(result);
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || "Upload failed. Ensure the photo shows an outdoor street.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <Camera size={20} aria-hidden="true" />
            <h2 id="report-modal-title">Report Street Waterlogging</h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="modal-close-btn"
            aria-label="Close report dialog"
            onClick={onClose}
            disabled={submitting}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form className="report-form" onSubmit={handleSubmit} noValidate>
          <p className="report-helper">
            Upload an outdoor street photo. Stage-1 filters out non-street images; Stage-2 classifies
            flood severity (L0-L3) and updates the road&apos;s AHP risk score.
          </p>

          {errorMsg ? (
            <div className="form-error-banner" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          <div className="form-field">
            <label htmlFor="report-photo-input">Street Photograph (JPG, PNG, or WebP)</label>
            <input
              id="report-photo-input"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              disabled={submitting}
              required
            />
            {previewUrl ? (
              <div className="upload-preview-wrap">
                <img
                  src={previewUrl}
                  alt="Selected street waterlogging preview"
                  width={160}
                  height={100}
                  className="upload-preview-img"
                />
                <span className="upload-file-meta">
                  {imageFile?.name} ({Math.round((imageFile?.size ?? 0) / 1024)} KB)
                </span>
              </div>
            ) : null}
          </div>

          <div className="coord-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleUseBrowserGps}
              disabled={submitting}
            >
              <Navigation size={15} aria-hidden="true" />
              Use My GPS
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onRequestMapPick?.()}
              disabled={submitting}
            >
              <Crosshair size={15} aria-hidden="true" />
              Pick Pin on Map
            </button>
          </div>
          {geoStatus ? (
            <p className="geo-status-text" role="status">
              {geoStatus}
            </p>
          ) : null}

          <div className="coord-grid">
            <div className="form-field">
              <label htmlFor="report-lat-input">Latitude</label>
              <input
                id="report-lat-input"
                type="number"
                step="0.0001"
                min="-90"
                max="90"
                value={lat}
                onChange={(event) => setLat(event.target.value)}
                disabled={submitting}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="report-lon-input">Longitude</label>
              <input
                id="report-lon-input"
                type="number"
                step="0.0001"
                min="-180"
                max="180"
                value={lon}
                onChange={(event) => setLon(event.target.value)}
                disabled={submitting}
                required
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="report-notes-input">Street / Landmark Notes (optional)</label>
            <textarea
              id="report-notes-input"
              rows={2}
              placeholder="e.g., Near Silk Board service road underpass"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Analyzing Street Photo..." : "Analyze & Submit Report"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
