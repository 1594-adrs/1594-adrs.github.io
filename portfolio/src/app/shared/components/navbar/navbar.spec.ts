import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Navbar } from './navbar';
import { NAV_LINKS } from '../../data/portfolio.data';

describe('Navbar', () => {
  beforeEach(async () => {
    // Other specs stub matchMedia without listeners on the shared window; pin a full MediaQueryList.
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
    await TestBed.configureTestingModule({
      imports: [Navbar],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('should create', () => {
    const fixture = TestBed.createComponent(Navbar);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render navigation links', () => {
    const fixture = TestBed.createComponent(Navbar);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('.nav-item').length).toBe(NAV_LINKS.length);
  });

  it('should toggle menu on button click', () => {
    const fixture = TestBed.createComponent(Navbar);
    const component = fixture.componentInstance;
    expect(component.isMenuOpen()).toBeFalsy();
    component.toggleMenu();
    expect(component.isMenuOpen()).toBeTruthy();
  });

  it('should close menu when scrolling to section', () => {
    const fixture = TestBed.createComponent(Navbar);
    const component = fixture.componentInstance;
    component.toggleMenu();
    expect(component.isMenuOpen()).toBeTruthy();
    component.scrollToSection('about');
    expect(component.isMenuOpen()).toBeFalsy();
    expect(component.activeLink()).toBe('about');
  });

  it('closes the menu when focus leaves the nav, without pulling focus back', () => {
    const fixture = TestBed.createComponent(Navbar);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const nav = el.querySelector('nav')!;
    const outside = document.createElement('button');
    document.body.append(el, outside);
    const component = fixture.componentInstance;
    component.toggleMenu();

    el.querySelector<HTMLElement>('.nav-link')!.focus();
    el.querySelector<HTMLElement>('.logo')!.focus();
    expect(component.isMenuOpen()).toBe(true);
    nav.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }));
    expect(component.isMenuOpen()).toBe(true);

    outside.focus();
    expect(component.isMenuOpen()).toBe(false);
    expect(document.activeElement).toBe(outside);
    el.remove();
    outside.remove();
  });

  it('observes sections with a viewport band so tall sections on phones still activate', () => {
    const options: IntersectionObserverInit[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(_cb: IntersectionObserverCallback, opts: IntersectionObserverInit) {
          options.push(opts);
        }
        observe() {}
        disconnect() {}
      },
    );
    const section = document.createElement('section');
    section.id = 'about';
    document.body.appendChild(section);
    const fixture = TestBed.createComponent(Navbar);
    fixture.componentInstance.reobserve();
    section.remove();
    vi.unstubAllGlobals();
    expect(options.at(-1)).toEqual({ rootMargin: '-35% 0px -60% 0px', threshold: 0 });
  });
});
