/**
 * Turns any picture the browser can read into a small square PNG. Redrawing it
 * drops scripts and metadata, so an SVG upload is safe to accept.
 */
export class BrandImage {
  static async toPng(file: File, size: number, maxLength: number): Promise<string> {
    const image = await BrandImage.load(file);
    // A detailed picture can exceed the limit at full size: step down until it fits.
    for (let side = size; side >= 32; side = Math.floor(side * 0.75)) {
      const url = BrandImage.draw(image, side);
      if (url.length <= maxLength) return url;
    }
    throw new Error('That image is too detailed to store');
  }

  private static draw(image: HTMLImageElement, side: number): string {
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot resize images');
    // Fitted, not stretched: a wide logo keeps its shape with clear space around it.
    const width = image.naturalWidth || side;
    const height = image.naturalHeight || side;
    const scale = side / Math.max(width, height);
    context.drawImage(image, (side - width * scale) / 2, (side - height * scale) / 2, width * scale, height * scale);
    return canvas.toDataURL('image/png');
  }

  private static load(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('That file is not an image the browser can read'));
      };
      image.src = url;
    });
  }
}
