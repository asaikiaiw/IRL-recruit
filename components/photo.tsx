"use client";
import { useAction, useToast } from "./client";
import { Avatar } from "./avatar";
import { Button, Card } from "./ui";
import { setMyAvatar } from "@/app/actions";

const SIZE = 256;

// Crops to a centred square and shrinks in the browser, so only a small JPEG is stored.
async function toSquareJpeg(file: File) {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff"; // transparent areas would otherwise turn black
  g.fillRect(0, 0, SIZE, SIZE);
  g.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function PhotoCard({ name, avatar }: { name: string; avatar: string | null }) {
  const { run, pending } = useAction();
  const toast = useToast();

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ""; // lets the same file be chosen again
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast("Choose a JPG, PNG or WebP image.", true);
    if (file.size > 8 * 1024 * 1024) return toast("The image is larger than 8 MB.", true);
    try {
      const data = await toSquareJpeg(file);
      run(() => setMyAvatar(data), "Profile photo updated.");
    } catch {
      toast("That image could not be read.", true);
    }
  }

  return (
    <Card title="Profile photo" className="mb-4 max-w-lg">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={name} src={avatar} size={88} />
        <label className="cursor-pointer rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:brightness-110">
          {pending ? "Saving…" : avatar ? "Change photo" : "Upload photo"}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={pending} onChange={(e) => pick(e.target)} />
        </label>
        {avatar && <Button variant="secondary" disabled={pending} onClick={() => run(() => setMyAvatar(null), "Photo removed.")}>Remove</Button>}
      </div>
    </Card>
  );
}
