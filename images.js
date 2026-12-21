/* SportSpot photo preparation. Every chosen photo is decoded, resized (max 1600 px) and re-encoded as JPEG
   in the browser before upload. Re-encoding also removes hidden metadata such as GPS location. */
(() => {
  const MAX_PHOTOS = 5, MAX_SOURCE_BYTES = 15 * 1024 * 1024, MAX_EDGE = 1600, MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

  async function decode(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_e) { /* fall back */ }
    }
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  const toBlob = (canvas, q) => new Promise(res => canvas.toBlob(res, 'image/jpeg', q));

  // Returns a JPEG Blob (under 2 MB) ready for upload, or throws an Error with a friendly message.
  async function prepare(file) {
    if (!file || !/^image\//i.test(file.type || '')) throw new Error('Please choose an image file (JPG, PNG or WebP).');
    if (file.size > MAX_SOURCE_BYTES) throw new Error('That photo is too large. Choose one under 15 MB.');
    let img;
    try { img = await decode(file); } catch (_e) { throw new Error('This photo format is not supported. Please use a JPG, PNG or WebP image.'); }
    const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
    if (!w || !h) throw new Error('This photo could not be read. Please choose another one.');
    let edge = MAX_EDGE, blob = null;
    for (const q of [0.82, 0.7, 0.55]) {
      const scale = Math.min(1, edge / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale)); canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);   // flatten PNG transparency
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      blob = await toBlob(canvas, q);
      if (blob && blob.size <= MAX_UPLOAD_BYTES) break;
      edge = Math.round(edge * 0.8);
    }
    if (img.close) img.close();
    if (!blob || blob.size > MAX_UPLOAD_BYTES) throw new Error('This photo could not be compressed enough. Please choose a smaller one.');
    return blob;
  }
  window.SportSpotImages = { MAX_PHOTOS, prepare };
})();
