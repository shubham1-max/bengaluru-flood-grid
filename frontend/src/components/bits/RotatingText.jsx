import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";

const segmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter("en", { granularity: "grapheme" })
    : null;

const splitIntoCharacters = (text) =>
  segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);

const FLIP_STYLE = { transformOrigin: "50% 50% -0.45em", backfaceVisibility: "hidden" };

const EFFECTS = {
  slide: (up) => ({
    initial: { y: up ? "100%" : "-100%", opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: up ? "-120%" : "120%", opacity: 0 },
    transition: { type: "spring", damping: 25, stiffness: 300 },
  }),
  flip: (up) => ({
    initial: { rotateX: up ? -90 : 90, opacity: 0, transformPerspective: 480 },
    animate: { rotateX: 0, opacity: 1, transformPerspective: 480 },
    exit: { rotateX: up ? 90 : -90, opacity: 0, transformPerspective: 480 },
    transition: { type: "tween", duration: 0.48, ease: [0.34, 1.4, 0.64, 1] },
  }),
};

const RotatingText = forwardRef(function RotatingText(
  {
    texts = [],
    effect = "flip",
    direction = "up",
    rotationInterval = 2400,
    staggerDuration = 0.015,
    loop = true,
    auto = true,
    pauseOnHover = true,
    splitBy = "words",
    mainClassName = "",
    onNext,
    ...rest
  },
  ref
) {
  const [currentTextIndex, setCurrentTextIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const indexRef = useRef(0);
  const reduceMotion = useReducedMotion();

  const lastIndex = Math.max(texts.length - 1, 0);
  const activeIndex = Math.min(currentTextIndex, lastIndex);

  const elements = useMemo(() => {
    const currentText = texts[activeIndex] ?? "";
    if (splitBy === "characters") {
      return currentText.split(" ").map((word, i, arr) => ({
        characters: splitIntoCharacters(word),
        needsSpace: i !== arr.length - 1,
      }));
    }
    return currentText.split(" ").map((word, i, arr) => ({
      characters: [word],
      needsSpace: i !== arr.length - 1,
    }));
  }, [texts, activeIndex, splitBy]);

  const goTo = useCallback(
    (index) => {
      if (index === indexRef.current) return;
      indexRef.current = index;
      setCurrentTextIndex(index);
      onNext?.(index);
    },
    [onNext]
  );

  const next = useCallback(() => {
    const current = Math.min(indexRef.current, lastIndex);
    goTo(current < lastIndex ? current + 1 : loop ? 0 : current);
  }, [lastIndex, loop, goTo]);

  useImperativeHandle(
    ref,
    () => ({
      next,
      jumpTo: (i) => goTo(Math.max(0, Math.min(i, lastIndex))),
      reset: () => goTo(0),
    }),
    [next, goTo, lastIndex]
  );

  useEffect(() => {
    if (!auto || (pauseOnHover && hovered) || reduceMotion || texts.length <= 1) return undefined;
    const id = setTimeout(next, rotationInterval);
    return () => clearTimeout(id);
  }, [next, rotationInterval, auto, pauseOnHover, hovered, activeIndex, reduceMotion, texts.length]);

  const preset = (EFFECTS[effect] ?? EFFECTS.slide)(direction !== "down");
  const charStyle = effect === "flip" ? FLIP_STYLE : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <span
        className={`relative inline-flex flex-wrap whitespace-pre-wrap ${mainClassName}`.trim()}
        onMouseEnter={() => pauseOnHover && setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        {...rest}
      >
        <span className="sr-only">{texts[activeIndex]}</span>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={activeIndex}
            className="relative flex flex-wrap whitespace-pre-wrap"
            aria-hidden="true"
          >
            {elements.map((wordObj, wordIdx, arr) => {
              const offset = arr
                .slice(0, wordIdx)
                .reduce((acc, w) => acc + w.characters.length, 0);
              return (
                <span key={wordIdx} className="inline-flex">
                  {wordObj.characters.map((ch, charIdx) => (
                    <motion.span
                      key={charIdx}
                      initial={reduceMotion ? false : preset.initial}
                      animate={preset.animate}
                      exit={reduceMotion ? undefined : preset.exit}
                      transition={{ ...preset.transition, delay: (offset + charIdx) * staggerDuration }}
                      className="inline-block"
                      style={charStyle}
                    >
                      {ch}
                    </motion.span>
                  ))}
                  {wordObj.needsSpace && <span className="whitespace-pre"> </span>}
                </span>
              );
            })}
          </motion.span>
        </AnimatePresence>
      </span>
    </MotionConfig>
  );
});

export default RotatingText;
