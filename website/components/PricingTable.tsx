'use client';

import { useState } from 'react';
import { PLANS } from '@/lib/content';
import { DOWNLOADS } from '@/lib/site';

const Check = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5L20 7" /></svg>
);

export default function PricingTable() {
  const [yearly, setYearly] = useState(true);

  return (
    <>
      <div className="billing reveal" role="radiogroup" aria-label="Billing period">
        <button type="button" role="radio" aria-checked={!yearly} onClick={() => setYearly(false)}>Monthly</button>
        <button type="button" role="radio" aria-checked={yearly} onClick={() => setYearly(true)}>Yearly <em>2 months free</em></button>
        <span className="billing__thumb" style={{ transform: `translateX(${yearly ? '100%' : '0'})` }} aria-hidden="true" />
      </div>

      <div className="plans">
        {PLANS.map((p, i) => {
          const later = yearly ? p.yearly : p.monthly;
          const per = yearly ? '/year' : '/month';
          return (
            <article key={p.id} className={`plan reveal${p.highlight ? ' plan--hl' : ''}`} style={{ ['--d' as string]: `${i * 0.1}s` }} aria-labelledby={`plan-${p.id}`}>
              {p.highlight && <span className="plan__flag">Most popular</span>}
              <h2 id={`plan-${p.id}`} className="plan__name">{p.name}</h2>
              <p className="plan__blurb">{p.blurb}</p>
              <div className="plan__price">
                <span className="plan__now">$0</span>
                <span className="plan__per">{p.monthly === 0 ? 'forever' : 'during beta'}</span>
              </div>
              <p className="plan__later" aria-live="polite">
                {p.monthly === 0 ? 'Free plan stays free after 1.0' : <>Then <b key={per}>${later}{per}</b> after 1.0</>}
              </p>
              <a href={DOWNLOADS.installer} className={`btn btn--lg ${p.highlight ? 'btn--primary' : 'btn--ghost'} plan__cta`}>{p.cta}</a>
              <ul className="plan__list">
                {p.features.map((f) => <li key={f}><Check />{f}</li>)}
              </ul>
            </article>
          );
        })}
      </div>
    </>
  );
}
