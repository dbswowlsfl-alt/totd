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

/** OpenAI vision 타일·요금 폭주를 막기 위해 긴 변을 적당히 자른다. */
const SCHEDULE_MAX_EDGE = 1280;
const SCHEDULE_MAX_DATA_URL_LEN = 1_800_000;

/**
 * 근무표 사진 → JPEG/WebP base64.
 * iPhone HEIC 등 서버가 안 받는 포맷도 브라우저가 디코딩되면 변환한다.
 */
export async function compressSchedulePhoto(
  file: File,
): Promise<{ base64: string; mime: string }> {
  const type = (file.type || "").toLowerCase();
  if (
    type &&
    !type.startsWith("image/") &&
    type !== "application/octet-stream"
  ) {
    throw new Error("이미지 파일만 올릴 수 있어요.");
  }

  let img: HTMLImageElement;
  try {
    img = await loadImage(file);
  } catch {
    throw new Error(
      "이 사진을 열 수 없어요. iPhone이면 사진을 ‘JPG로 저장’하거나 PNG/JPG로 다시 올려 주세요.",
    );
  }

  let dataUrl = renderDataUrl(img, SCHEDULE_MAX_EDGE, 0.78);
  if (dataUrl.length > SCHEDULE_MAX_DATA_URL_LEN) {
    dataUrl = renderDataUrl(img, 1024, 0.72);
  }
  if (dataUrl.length > SCHEDULE_MAX_DATA_URL_LEN) {
    dataUrl = renderDataUrl(img, 900, 0.65);
  }
  if (dataUrl.length > SCHEDULE_MAX_DATA_URL_LEN) {
    throw new Error("사진이 너무 커요. 더 작게 찍거나 JPG로 줄여 주세요.");
  }

  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("이미지 변환에 실패했어요.");
  const header = dataUrl.slice(0, comma);
  const mime = header.includes("image/webp")
    ? "image/webp"
    : header.includes("image/jpeg")
      ? "image/jpeg"
      : "image/png";
  return { base64: dataUrl.slice(comma + 1), mime };
}
