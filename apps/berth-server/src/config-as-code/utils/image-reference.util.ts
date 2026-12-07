/** Splits `registry:5000/org/app:tag` into image and tag; a missing tag means latest. */
export class ImageReferenceUtil {
  static split(reference: string): { image: string; tag: string } {
    const separator = reference.lastIndexOf(':');
    const hasTag = separator > reference.lastIndexOf('/');
    return hasTag
      ? { image: reference.slice(0, separator), tag: reference.slice(separator + 1) }
      : { image: reference, tag: 'latest' };
  }

  static join(image: string, tag: string | null): string {
    return `${image}:${tag ?? 'latest'}`;
  }
}
