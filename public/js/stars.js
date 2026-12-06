const STAR_PATH =
  'M12 2.25l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.15l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z';

let uidCounter = 0;

function createStarSvg(fillType) {
  const uid = `sg_${++uidCounter}`;
  const gold = '#f5b82e';
  const empty = '#454545';

  if (fillType === 'full') {
    return `<svg class="star-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="${STAR_PATH}" fill="${gold}" stroke="${gold}" stroke-width="1"/>
    </svg>`;
  }
  if (fillType === 'half') {
    return `<svg class="star-svg" viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="${uid}">
          <stop offset="50%" stop-color="${gold}"/>
          <stop offset="50%" stop-color="${empty}"/>
        </linearGradient>
      </defs>
      <path d="${STAR_PATH}" fill="url(#${uid})" stroke="${gold}" stroke-width="1"/>
    </svg>`;
  }
  return `<svg class="star-svg" viewBox="0 0 24 24" aria-hidden="true">
    <path d="${STAR_PATH}" fill="${empty}" stroke="#606060" stroke-width="1"/>
  </svg>`;
}

export function formatRatingNumber(val) {
  if (val === null || val === undefined || val === '') return '—';
  const n = Number(val);
  return Number.isInteger(n) ? `${n}.0` : n.toFixed(1);
}

/**
 * Creates a half-star picker or read-only display element.
 * Supports 0.5 to 5.0 increments; clicking the already-selected value clears it when allowClear=true.
 */
export function createStarPicker({
  value = null,
  size = 22,
  interactive = true,
  showValue = true,
  allowClear = true,
  onChange = null
} = {}) {
  let currentValue = value === null || value === undefined ? null : Number(value);
  let hoverValue = null;

  const wrap = document.createElement('div');
  wrap.className = `star-picker ${interactive ? 'interactive' : ''}`;
  wrap.style.setProperty('--star-size', `${size}px`);
  wrap.setAttribute('role', interactive ? 'radiogroup' : 'img');
  wrap.setAttribute(
    'aria-label',
    currentValue !== null ? `Rated ${currentValue} out of 5 stars` : 'Not yet rated'
  );

  const slots = [];
  for (let i = 1; i <= 5; i++) {
    const slot = document.createElement('span');
    slot.className = 'star-slot';

    const iconHolder = document.createElement('span');
    iconHolder.style.display = 'contents';
    slot.appendChild(iconHolder);

    if (interactive) {
      const leftBtn = document.createElement('button');
      leftBtn.type = 'button';
      leftBtn.className = 'star-half-btn left';
      leftBtn.title = `${i - 0.5} stars`;
      leftBtn.setAttribute('aria-label', `${i - 0.5} stars`);

      const rightBtn = document.createElement('button');
      rightBtn.type = 'button';
      rightBtn.className = 'star-half-btn right';
      rightBtn.title = `${i} stars`;
      rightBtn.setAttribute('aria-label', `${i} stars`);

      const leftVal = i - 0.5;
      const rightVal = i;

      leftBtn.addEventListener('mouseenter', () => {
        hoverValue = leftVal;
        paint();
      });
      rightBtn.addEventListener('mouseenter', () => {
        hoverValue = rightVal;
        paint();
      });

      const commit = (chosen, ev) => {
        ev.stopPropagation();
        const next = allowClear && currentValue === chosen ? null : chosen;
        currentValue = next;
        hoverValue = null;
        paint();
        if (onChange) onChange(next);
      };

      leftBtn.addEventListener('click', (ev) => commit(leftVal, ev));
      rightBtn.addEventListener('click', (ev) => commit(rightVal, ev));

      slot.appendChild(leftBtn);
      slot.appendChild(rightBtn);
    }

    slots.push({ index: i, iconHolder });
    wrap.appendChild(slot);
  }

  let valueLabel = null;
  if (showValue) {
    valueLabel = document.createElement('span');
    valueLabel.className = 'star-value-text';
    wrap.appendChild(valueLabel);
  }

  if (interactive) {
    wrap.addEventListener('mouseleave', () => {
      hoverValue = null;
      paint();
    });
  }

  function paint() {
    const display = hoverValue !== null ? hoverValue : currentValue;
    for (const s of slots) {
      let fill = 'empty';
      if (display !== null) {
        if (display >= s.index) fill = 'full';
        else if (display >= s.index - 0.5) fill = 'half';
      }
      s.iconHolder.innerHTML = createStarSvg(fill);
    }
    if (valueLabel) {
      if (display !== null) {
        valueLabel.textContent = formatRatingNumber(display);
        valueLabel.classList.remove('unrated');
      } else {
        valueLabel.textContent = 'Rate';
        valueLabel.classList.add('unrated');
      }
    }
  }

  paint();

  wrap.setValue = (nextVal) => {
    currentValue = nextVal === null || nextVal === undefined ? null : Number(nextVal);
    hoverValue = null;
    paint();
  };

  wrap.getValue = () => currentValue;

  return wrap;
}
