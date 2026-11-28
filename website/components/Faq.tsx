'use client';

import { useState } from 'react';
import { FAQ } from '@/lib/content';
import SplitHeading from './SplitHeading';

type Item = { q: string; a: string };

export default function Faq({ items = FAQ, title = 'Questions, answered', id = 'faq' }: { items?: readonly Item[]; title?: string; id?: string }) {
  const [open, setOpen] = useState(0);
  return (
    <section className="faq wrap wrap--narrow" id={id}>
      <SplitHeading text={title} />
      <div className="faq__list reveal">
        {items.map((f, i) => {
          const isOpen = open === i;
          return (
            <div key={f.q} className={`faq__item${isOpen ? ' is-open' : ''}`}>
              <h3>
                <button type="button" aria-expanded={isOpen} aria-controls={`${id}-${i}`} onClick={() => setOpen(isOpen ? -1 : i)}>
                  {f.q}<i aria-hidden="true" />
                </button>
              </h3>
              <div className="faq__a" id={`${id}-${i}`} role="region" aria-hidden={!isOpen}>
                <p>{f.a}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
