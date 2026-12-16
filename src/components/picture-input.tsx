"use client";

import { createElement, useRef, useState } from "react";
import { Briefcase, Car, Crop, ImagePlus, Package, Trash2, User, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DialogFrame } from "@/components/modal";
import { useDialog } from "@/components/use-dialog";

/** Same look as the placeholders in lists (Avatar / GearPicture). */
const PLACEHOLDER = {
  person: "border-border bg-muted text-muted-foreground",
  car: "border-border bg-muted text-muted-foreground",
  item: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  container: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
} as const;
const ICON = { person: User, car: Car, item: Package, container: Briefcase } as const;

/** Square icon buttons that grow with the row (size-auto lets the grid decide). */
const BTN = "aspect-square h-auto w-full rounded-xl [&_svg]:size-6";

/** Saved pictures are square, this many pixels a side (small uploads, sharp on phones). */
const OUT = 512;
/** Crop frame size on screen (CSS px); the frame shrinks on narrow phones. */
const FRAME = 288;

type Img = { url: string; w: number; h: number };
type View = { zoom: number; x: number; y: number };

/** Keep the picture covering the whole square: no empty edges, whatever the pan and zoom. */
function clamp(v: View, img: Img, frame: number): View {
  const base = frame / Math.min(img.w, img.h);
  const w = img.w * base * v.zoom;
  const h = img.h * base * v.zoom;
  return {
    zoom: v.zoom,
    x: Math.min(0, Math.max(frame - w, v.x)),
    y: Math.min(0, Math.max(frame - h, v.y)),
  };
}

/** Centred view at a zoom level. */
function centred(img: Img, frame: number, zoom = 1): View {
  const base = frame / Math.min(img.w, img.h);
  return clamp({ zoom, x: (frame - img.w * base * zoom) / 2, y: (frame - img.h * base * zoom) / 2 }, img, frame);
}

async function render(img: Img, v: View, frame: number): Promise<string> {
  const el = new Image();
  el.src = img.url;
  await el.decode();
  const scale = (frame / Math.min(img.w, img.h)) * v.zoom; // screen px per image px
  const side = frame / scale; // image px visible in the frame
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(OUT, Math.round(side));
  canvas.getContext("2d")!.drawImage(el, -v.x / scale, -v.y / scale, side, side, 0, 0, canvas.width, canvas.height);
  const webp = canvas.toDataURL("image/webp", 0.82);
  // Safari can't encode WebP and silently returns PNG: use JPEG there.
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
}

/**
 * Optional square profile picture. After choosing a photo, a crop popup lets the user move
 * (drag) and zoom (pinch, wheel or slider) it inside a square. Posts `picture` (data URL of the
 * cropped image) or `pictureRemove=1`; the server action stores it with savePictureFromForm().
 */
export function PictureInput({
  pictureId,
  label = "Kép (opcionális)",
  round,
  kind = "item",
  placeholderText,
  placeholderClass,
}: {
  pictureId?: string | null;
  label?: string;
  /** what the picture is of: picks the placeholder shown without a picture */
  kind?: "person" | "car" | "item" | "container";
  /** people without a picture: their initials */
  placeholderText?: string;
  /** colours of the placeholder (people: their own colour, as in lists) */
  placeholderClass?: string;
  /** people: shown as a circle everywhere, so preview and crop frame are round too */
  round?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState("");
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [img, setImg] = useState<Img | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  /** the crop frame's width on screen (narrower than FRAME on small phones) */
  const [side, setSide] = useState(FRAME);
  const dialog = useDialog();
  const { open: openCrop, close: closeCrop } = dialog;
  const frameRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const preview = data || (!removed && pictureId ? `/kep/${pictureId}` : null);

  const frame = () => frameRef.current?.clientWidth ?? FRAME;
  const zoomTo = (zoom: number, cx?: number, cy?: number) =>
    setView((v) => {
      if (!img) return v;
      const f = frame();
      const z = Math.min(4, Math.max(1, zoom));
      // Keep the point under the fingers (or the centre) where it is.
      const px = cx ?? f / 2;
      const py = cy ?? f / 2;
      const k = z / v.zoom;
      return clamp({ zoom: z, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, img, f);
    });

  /** Open the crop popup for a photo (a newly chosen file, or the saved picture). */
  const startCrop = async (source: Blob) => {
    try {
      setError(null);
      const url = URL.createObjectURL(source);
      const el = new Image();
      el.src = url;
      await el.decode();
      const next = { url, w: el.naturalWidth, h: el.naturalHeight };
      setImg(next);
      setView(centred(next, FRAME));
      openCrop();
      // The frame may be narrower than FRAME on small phones: re-centre once it's laid out.
      requestAnimationFrame(() => {
        setSide(frame());
        setView(centred(next, frame()));
      });
    } catch {
      setError("Ezt a képet nem sikerült beolvasni.");
    }
  };

  const base = img ? (side / Math.min(img.w, img.h)) * view.zoom : 1;

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {/* Picture + three buttons fill the row: the picture takes two shares, each button one. */}
      <div className="grid w-full grid-cols-[2fr_1fr_1fr_1fr] items-center gap-2">
        {/* Shows what the picture will look like; without one, the same placeholder as everywhere else. */}
        <div
          className={cn(
            "flex aspect-square w-full items-center justify-center overflow-hidden border",
            !preview && (placeholderClass ?? PLACEHOLDER[kind]),
            !preview && kind === "person" && "border-2",
            round ? "rounded-full" : "rounded-xl",
          )}
          data-testid="picture-preview"
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview / own route
            <img src={preview} alt="" className="size-full object-cover" />
          ) : kind === "person" && placeholderText ? (
            <span className="text-3xl font-semibold">{placeholderText}</span>
          ) : (
            createElement(ICON[kind], { className: "size-1/2", "aria-hidden": true })
          )}
        </div>
        <>
          <Button type="button" variant="outline" size="icon-lg" className={BTN} onClick={() => fileRef.current?.click()} aria-label={preview ? "Csere" : "Kép választása"} title={preview ? "Csere" : "Kép választása"} data-testid="picture-choose">
            <ImagePlus />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            className={BTN}
            disabled={!preview}
            aria-label="Kivágás igazítása"
            title="Kivágás igazítása"
            data-testid="picture-crop"
            onClick={async () => {
              // A newly chosen photo is re-cropped from the original; a saved one from the saved square.
              if (data && img) return openCrop();
              if (!pictureId) return;
              try {
                void startCrop(await (await fetch(`/kep/${pictureId}`)).blob());
              } catch {
                setError("A képet nem sikerült betölteni.");
              }
            }}
          >
            <Crop />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            className={cn(BTN, "text-destructive hover:text-destructive")}
            disabled={!preview}
            aria-label="Eltávolítás"
            title="Eltávolítás"
            data-testid="picture-remove"
            onClick={() => {
              setData("");
              setImg(null);
              setRemoved(true);
              if (fileRef.current) fileRef.current.value = "";
            }}
          >
            <Trash2 />
          </Button>
        </>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="picture-file"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          if (file) void startCrop(file);
        }}
      />
      <input type="hidden" name="picture" value={data} />
      <input type="hidden" name="pictureRemove" value={removed && !data ? "1" : ""} />
      {error && <p className="text-xs text-destructive">{error}</p>}

      <DialogFrame dialog={dialog} title="Kép kivágása" testId="crop-dialog">
        <div className="flex flex-col items-center gap-4 p-4">
          <p className="self-start text-sm text-muted-foreground">Húzd a képet, és nagyíts rá (két ujjal vagy a csúszkával), amíg jó a kivágás.</p>
          <div
            ref={frameRef}
            data-testid="crop-frame"
            className={cn("relative aspect-square w-full max-w-72 touch-none overflow-hidden bg-muted select-none", round ? "rounded-full" : "rounded-xl")}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pointers.current.size === 2) {
                const [a, b] = [...pointers.current.values()];
                pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
              }
            }}
            onPointerMove={(e) => {
              const prev = pointers.current.get(e.pointerId);
              if (!prev || !img) return;
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pointers.current.size === 2 && pinch.current) {
                const [a, b] = [...pointers.current.values()];
                const r = e.currentTarget.getBoundingClientRect();
                zoomTo((pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.dist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
              } else if (pointers.current.size === 1) {
                const dx = e.clientX - prev.x;
                const dy = e.clientY - prev.y;
                setView((v) => clamp({ ...v, x: v.x + dx, y: v.y + dy }, img, frame()));
              }
            }}
            onPointerUp={(e) => {
              pointers.current.delete(e.pointerId);
              if (pointers.current.size < 2) pinch.current = null;
            }}
            onPointerCancel={(e) => {
              pointers.current.delete(e.pointerId);
              pinch.current = null;
            }}
            onWheel={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              zoomTo(view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top);
            }}
          >
            {img && (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL being cropped
              <img
                src={img.url}
                alt=""
                draggable={false}
                className="absolute top-0 left-0 max-w-none origin-top-left"
                style={{ width: img.w * base, height: img.h * base, transform: `translate(${view.x}px, ${view.y}px)` }}
              />
            )}
            <span className={cn("pointer-events-none absolute inset-0 ring-2 ring-white/70 ring-inset", round ? "rounded-full" : "rounded-xl")} aria-hidden />
          </div>
          <label className="flex w-full max-w-72 items-center gap-3">
            <ZoomIn className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="sr-only">Nagyítás</span>
            <input
              type="range"
              min={1}
              max={4}
              step={0.01}
              value={view.zoom}
              onChange={(e) => zoomTo(Number(e.target.value))}
              className="h-11 w-full accent-primary"
              data-testid="crop-zoom"
            />
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t px-4 py-3">
          <Button type="button" variant="ghost" size="lg" onClick={() => closeCrop()}>
            Mégse
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={!img || busy}
            data-testid="crop-ok"
            onClick={async () => {
              if (!img) return;
              setBusy(true);
              try {
                setData(await render(img, view, frame()));
                setRemoved(false);
                closeCrop();
              } catch {
                setError("Ezt a képet nem sikerült kivágni.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Kész
          </Button>
        </div>
      </DialogFrame>
    </div>
  );
}
