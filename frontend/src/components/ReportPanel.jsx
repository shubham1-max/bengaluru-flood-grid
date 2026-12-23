import { useEffect, useRef, useState } from "react";
import { AlertCircle, Crosshair, Navigation } from "lucide-react";
import { submitIncident } from "../api/client";
import { gsap, prefersReducedMotion, useGSAP } from "../lib/gsapSetup";
import Button from "./ui/Button";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export default function ReportPanel({
  initialCoords,
  onRequestMapPick,
  onSubmitted,
  onCancel,
  onStepProgress,
}) {
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [lat, setLat] = useState(String(initialCoords?.lat ?? 12.9592));
  const [lon, setLon] = useState(String(initialCoords?.lon ?? 77.5738));
  const [notes, setNotes] = useState("");
  const [geoStatus, setGeoStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const scanScopeRef = useRef(null);

  useEffect(() => {
    if (initialCoords && Number.isFinite(initialCoords.lat) && Number.isFinite(initialCoords.lon)) {
      setLat(String(initialCoords.lat));
      setLon(String(initialCoords.lon));
    }
  }, [initialCoords]);

  useEffect(() => {
    onStepProgress?.({ hasPhoto: Boolean(imageFile), submitting });
  }, [imageFile, submitting, onStepProgress]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useGSAP(
    () => {
      if (!submitting || prefersReducedMotion() || !scanScopeRef.current) return undefined;
      try {
        const tl = gsap.timeline({ repeat: -1 });
        tl.fromTo(".js-scan-beam", { y: 0 }, { y: 110, duration: 0.9, ease: "power1.inOut" });
        return () => tl.kill();
      } catch {
        return undefined;
      }
    },
    { scope: scanScopeRef, dependencies: [submitting] }
  );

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
    setGeoStatus("Requesting GPS fix…");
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
    } catch (err) {
      setErrorMsg(err?.message || "Upload failed. Ensure the photo shows an outdoor street.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="flex flex-col gap-3.5" onSubmit={handleSubmit} noValidate>
      {errorMsg ? (
        <div
          className="flex items-center gap-2 rounded-[2px] border-2 border-[#09090B] bg-[#FFE4E6] px-3 py-2.5 text-sm font-semibold text-[#9F1239]"
          role="alert"
        >
          <AlertCircle size={16} aria-hidden="true" className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5" ref={scanScopeRef}>
        <label htmlFor="report-photo-input" className="font-mono text-xs font-bold uppercase text-[#09090B]">
          Street Photograph (JPG, PNG, or WebP)
        </label>
        <input
          id="report-photo-input"
          name="street_photo"
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          disabled={submitting}
          required
          className="block w-full rounded-[2px] border-2 border-[#09090B] bg-[#FFFFFF] px-2.5 py-2 text-sm text-[#09090B] file:mr-3 file:rounded-[2px] file:border-2 file:border-[#09090B] file:bg-[#FACC15] file:px-2.5 file:py-1 file:font-mono file:text-xs file:font-bold file:uppercase file:text-[#09090B] hover:file:bg-[#EAB308] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2"
        />
        {previewUrl ? (
          <div className="relative mt-1 flex items-center gap-3 overflow-hidden border-2 border-[#09090B] bg-[#FAF8F2] p-2">
            {submitting ? (
              <div
                aria-hidden="true"
                className="js-scan-beam pointer-events-none absolute inset-x-0 top-0 z-10 h-1 bg-[#FACC15] shadow-[0_0_10px_#FACC15]"
              />
            ) : null}
            <img
              src={previewUrl}
              alt="Selected street waterlogging preview"
              width={160}
              height={100}
              className="h-20 w-30 border border-[#09090B] object-cover"
            />
            <span className="font-mono-num text-xs text-[#47474E] break-all">
              {imageFile?.name} ({Math.round((imageFile?.size ?? 0) / 1024)} KB)
            </span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2.5">
        <Button
          type="button"
          variant="chalk"
          size="md"
          onClick={handleUseBrowserGps}
          disabled={submitting}
          className="min-h-[44px] sm:min-h-10"
        >
          <Navigation size={15} aria-hidden="true" />
          <span>Use My GPS</span>
        </Button>
        <Button
          type="button"
          variant="chalk"
          size="md"
          onClick={() => onRequestMapPick?.()}
          disabled={submitting}
          className="min-h-[44px] sm:min-h-10"
        >
          <Crosshair size={15} aria-hidden="true" />
          <span>Pick Pin on Map</span>
        </Button>
      </div>

      {geoStatus ? (
        <p className="font-mono m-0 text-xs text-[#47474E]" role="status" aria-live="polite">
          {geoStatus}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="report-lat-input" className="font-mono text-xs font-bold uppercase text-[#09090B]">
            Latitude
          </label>
          <input
            id="report-lat-input"
            name="latitude"
            type="number"
            inputMode="decimal"
            autoComplete="off"
            step="0.0001"
            min="-90"
            max="90"
            value={lat}
            onChange={(event) => setLat(event.target.value)}
            disabled={submitting}
            required
            className="min-h-[44px] sm:min-h-10 rounded-[2px] border-2 border-[#09090B] bg-[#FFFFFF] px-2.5 py-2 font-mono-num text-sm text-[#09090B] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="report-lon-input" className="font-mono text-xs font-bold uppercase text-[#09090B]">
            Longitude
          </label>
          <input
            id="report-lon-input"
            name="longitude"
            type="number"
            inputMode="decimal"
            autoComplete="off"
            step="0.0001"
            min="-180"
            max="180"
            value={lon}
            onChange={(event) => setLon(event.target.value)}
            disabled={submitting}
            required
            className="min-h-[44px] sm:min-h-10 rounded-[2px] border-2 border-[#09090B] bg-[#FFFFFF] px-2.5 py-2 font-mono-num text-sm text-[#09090B] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="report-notes-input" className="font-mono text-xs font-bold uppercase text-[#09090B]">
          Street / Landmark Notes (optional)
        </label>
        <textarea
          id="report-notes-input"
          name="notes"
          autoComplete="off"
          rows={2}
          placeholder="e.g., Near Silk Board service road underpass…"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          disabled={submitting}
          className="rounded-[2px] border-2 border-[#09090B] bg-[#FFFFFF] px-2.5 py-2 text-sm text-[#09090B] placeholder:text-[#47474E] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#09090B] focus-visible:ring-offset-2"
        />
      </div>

      <div className="flex flex-wrap justify-end gap-2.5 pt-1.5">
        {typeof onCancel === "function" ? (
          <Button
            type="button"
            variant="chalk"
            size="md"
            onClick={onCancel}
            disabled={submitting}
            className="min-h-[44px] sm:min-h-10"
          >
            Cancel
          </Button>
        ) : null}
        <Button
          type="submit"
          variant="rosewood"
          glare
          size="md"
          disabled={submitting}
          className="min-h-[44px] sm:min-h-10"
        >
          {submitting ? "Analyzing Street Photo…" : "Analyze & Submit Report"}
        </Button>
      </div>
    </form>
  );
}
