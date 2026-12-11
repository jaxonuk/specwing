import Image, { type ImageProps } from 'next/image';

/** An app screenshot that follows the site theme: the daylight capture, and its night twin from `-dark.webp`. */
export default function Shot({ src, alt, className, ...rest }: ImageProps & { src: string }) {
  const dark = src.replace(/\.webp$/, '-dark.webp');
  return (
    <>
      <Image src={src} alt={alt} className={`only-light${className ? ` ${className}` : ''}`} {...rest} />
      <Image src={dark} alt={alt} className={`only-dark${className ? ` ${className}` : ''}`} {...rest} priority={false} loading="lazy" />
    </>
  );
}
