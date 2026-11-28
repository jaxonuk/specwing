import type { ElementType } from 'react';

/** Heading whose words rise in one after another when it scrolls into view (driven by .reveal → .is-in). */
export default function SplitHeading({ text, as: Tag = 'h2', className = 'h2', id }: { text: string; as?: ElementType; className?: string; id?: string }) {
  const words = text.split(' ');
  return (
    <Tag className={`${className} reveal split`} id={id} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden="true" className="w" style={{ ['--w' as string]: i }}>
          {w}{i < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </Tag>
  );
}
