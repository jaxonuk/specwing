'use client';

import { useState } from 'react';
import { FAQ } from '@/lib/content';

export default function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section className="faq wrap wrap--narrow" id="faq">
      <h2 className="h2 reveal">Questions</h2>
      <div className="faq__list reveal">
        {FAQ.map((f, i) => {
          const isOpen = open === i;
          return (
            <div key={f.q} className={`faq__item${isOpen ? ' is-open' : ''}`}>
              <h3>
                <button type="button" aria-expanded={isOpen} aria-controls={`faq-${i}`} onClick={() => setOpen(isOpen ? -1 : i)}>
                  {f.q}<i aria-hidden="true" />
                </button>
              </h3>
              <div className="faq__a" id={`faq-${i}`} role="region" aria-hidden={!isOpen}>
                <p>{f.a}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
