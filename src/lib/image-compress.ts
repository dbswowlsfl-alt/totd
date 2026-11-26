"use client";

const MAX_EDGE = 960;
const FALLBACK_EDGE = 720;
const MAX_DATA_URL_LEN = 620_000;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("이미지를 읽지 못했어요."));
    };
    img.src = objectUrl;
  });
}

function renderDataUrl(
  img: HTMLImageElement,
  maxEdge: number,
  quality: number,
): string {
  const ratio = Math.min(1, maxEdge / Math.max(img.width, img.height, 1));
  const width = Math.max(1, Math.round(img.width * ratio));
  const height = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지 처리를 지원하지 않는 브라우저예요.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);

  const webp = canvas.toDataURL("image/webp", quality);
  if (webp.startsWith("data:image/webp;base64,")) {
    return webp;
  }
  return canvas.toDataURL("image/jpeg", quality);
}

export async function compressFoodPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("이미지 파일만 첨부할 수 있어요.");
  }
  const img = await loadImage(file);
  let dataUrl = renderDataUrl(img, MAX_EDGE, 0.8);
  if (dataUrl.length > MAX_DATA_URL_LEN) {
    dataUrl = renderDataUrl(img, FALLBACK_EDGE, 0.7);
  }
  if (dataUrl.length > MAX_DATA_URL_LEN) {
    dataUrl = renderDataUrl(img, 560, 0.62);
  }
  if (dataUrl.length > MAX_DATA_URL_LEN) {
    throw new Error("사진 용량이 너무 커요. 다른 사진을 선택해 주세요.");
  }
  return dataUrl;
}
