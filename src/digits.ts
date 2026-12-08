/** «Time digits»: each changed digit of m:ss animates on its own (Web Animations). */
export type DigitMode = 'instant' | 'roll' | 'blur' | 'drop' | 'flip';
const EO = 'cubic-bezier(.23,1,.32,1)';

export class Digits {
  cur = '';
  constructor(public el: HTMLElement, public mode: DigitMode, public reduced = false) {
    el.classList.add('dg', 'm-' + mode);
  }
  set(v: string) {
    if (v === this.cur) return;
    const prev = this.cur, el = this.el;
    this.cur = v;
    if (this.mode === 'instant' || this.reduced || prev.length !== v.length || !el.animate) {
      el.innerHTML = [...v].map((ch) => `<span class="c"><span>${ch}</span></span>`).join('');
      return;
    }
    [...v].forEach((ch, i) => {
      if (ch === prev[i]) return;
      const cell = el.children[i] as HTMLElement, old = cell.lastElementChild as HTMLElement, nu = document.createElement('span');
      nu.textContent = ch;
      for (const o of [...cell.children]) if (o !== old) o.remove();
      old.classList.add('o');
      cell.appendChild(nu);
      this.fx(cell, old, nu);
    });
  }
  private fx(cell: HTMLElement, o: HTMLElement, n: HTMLElement) {
    const A = (e: HTMLElement, k: Keyframe[], opt: KeyframeAnimationOptions = {}) => e.animate(k, { duration: 300, easing: EO, fill: 'both', ...opt });
    const done = () => o.remove();
    switch (this.mode) {
      case 'roll':
        A(o, [{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }]).onfinish = done;
        A(n, [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }]);
        break;
      case 'blur':
        A(o, [{ opacity: 1, filter: 'blur(0)', transform: 'none' }, { opacity: 0, filter: 'blur(4px)', transform: 'translateY(-.2em) scale(.92)' }], { duration: 280, easing: 'ease-out' }).onfinish = done;
        A(n, [{ opacity: 0, filter: 'blur(4px)', transform: 'translateY(.2em) scale(.92)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 280, delay: 40, easing: 'ease-out' });
        break;
      case 'drop':
        A(o, [{ opacity: 1, filter: 'blur(0)', transform: 'none' }, { opacity: 0, filter: 'blur(3.5px)', transform: 'translateY(.45em)' }], { duration: 200, easing: 'ease-in' }).onfinish = done;
        A(n, [{ opacity: 0, filter: 'blur(3.5px)', transform: 'translateY(-.6em)' }, { offset: 0.6, opacity: 1, filter: 'blur(0)', transform: 'translateY(.05em)' },
          { offset: 0.82, transform: 'translateY(-.012em)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 260, easing: 'linear' });
        break;
      case 'flip':
        cell.style.perspective = '2.2em';
        A(o, [{ transform: 'rotateX(0)' }, { transform: 'rotateX(90deg)' }], { duration: 160, easing: 'ease-in' }).onfinish = done;
        A(n, [{ opacity: 0, transform: 'rotateX(-90deg)' }, { offset: 0.01, opacity: 1, transform: 'rotateX(-90deg)' }, { opacity: 1, transform: 'rotateX(0)' }], { duration: 160, delay: 160, easing: 'ease-out' });
        break;
    }
  }
}
