const MAX_BYTES = 1024 * 1024;
const NOT_A_PICTURE = 'This file could not be opened as a picture. Please choose a JPG or PNG photo.';

/** A photo from the phone or computer as a small JPEG, made in the browser. */
export default async function smallJpeg(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); // unlike a plain canvas, it turns the photo the way the camera was held
    img.src = url;
    await img.decode().catch(() => { throw new Error(NOT_A_PICTURE); });
    const { naturalWidth: width, naturalHeight: height } = img;
    if (!width || !height) throw new Error(NOT_A_PICTURE);

    // Smaller again only if 1000 px would still be too heavy
    for (let side = 1000; side >= 400; side -= 200) {
      const scale = Math.min(1, side / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; // JPEG has no transparency
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.8); });
      if (blob && blob.size < MAX_BYTES) return blob;
    }
    throw new Error('This picture is too large. Please try a smaller one.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
