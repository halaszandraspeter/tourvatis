"use client";

import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const SIZE = 320;

/** Centre-crops to a square and shrinks it in the browser, so uploads stay tiny (~20–40 kB). */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(SIZE, side);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const webp = canvas.toDataURL("image/webp", 0.82);
  // Safari can't encode WebP and silently returns PNG: use JPEG there.
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
}

/**
 * Optional profile picture. Posts `picture` (data URL of the resized image) or `pictureRemove=1`;
 * the server action stores it with savePictureFromForm().
 */
export function PictureInput({ pictureId, label = "Kép (opcionális)" }: { pictureId?: string | null; label?: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState("");
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = data || (!removed && pictureId ? `/kep/${pictureId}` : null);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed bg-muted/40 text-muted-foreground hover:bg-muted"
          aria-label={preview ? "Kép cseréje" : "Kép hozzáadása"}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview / own route */}
          {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <ImagePlus className="size-7" />}
        </button>
        <div className="flex flex-col gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <ImagePlus /> {preview ? "Csere" : "Kép választása"}
          </Button>
          {preview && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setData("");
                setRemoved(true);
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              <Trash2 /> Eltávolítás
            </Button>
          )}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          if (!file) return;
          try {
            setError(null);
            setData(await shrink(file));
            setRemoved(false);
          } catch {
            setError("Ezt a képet nem sikerült beolvasni.");
          }
        }}
      />
      <input type="hidden" name="picture" value={data} />
      <input type="hidden" name="pictureRemove" value={removed && !data ? "1" : ""} />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
