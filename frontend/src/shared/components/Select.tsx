import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  id?: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-label"?: string;
  onChange: (value: string) => void;
}

interface MenuLayout {
  top: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  listboxLabel?: string;
}

function measureMenuLayout(
  trigger: HTMLButtonElement,
  fallbackLabel?: string,
): MenuLayout {
  const rect = trigger.getBoundingClientRect();
  const gap = 6;
  const viewportPadding = 12;
  const top = rect.bottom + gap;
  const availableBelow = window.innerHeight - top - viewportPadding;
  const maxHeight = Math.max(120, Math.min(260, availableBelow));
  const minWidth = rect.width;
  const maxWidth = Math.max(minWidth, Math.min(440, window.innerWidth - viewportPadding * 2));
  const left = Math.max(
    viewportPadding,
    Math.min(rect.left, window.innerWidth - minWidth - viewportPadding),
  );
  const labelText = trigger.labels?.[0]?.textContent?.trim();
  return {
    top,
    left,
    minWidth,
    maxWidth,
    maxHeight,
    listboxLabel: labelText || fallbackLabel,
  };
}

export function Select({
  id,
  value,
  options,
  placeholder,
  disabled = false,
  "aria-invalid": ariaInvalid,
  "aria-label": ariaLabel,
  onChange,
}: SelectProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [open, setOpen] = useState(false);
  const [menuLayout, setMenuLayout] = useState<MenuLayout | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const selectedIndex = options.findIndex((option) => option.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const isOpen = open && !disabled && menuLayout !== null;

  function openMenu() {
    if (disabled || options.length === 0 || !triggerRef.current) {
      return;
    }
    const trigger = triggerRef.current;
    const initialRect = trigger.getBoundingClientRect();
    if (window.innerHeight - initialRect.bottom < 160) {
      trigger.scrollIntoView({ block: "center" });
    }
    const layout = measureMenuLayout(trigger, ariaLabel);
    setMenuLayout(layout);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  }

  function closeMenu(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function selectOption(option: SelectOption) {
    onChange(option.value);
    closeMenu(true);
  }

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const activeButton = optionRefs.current[activeIndex];
    activeButton?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handleMouseDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (!target) {
        return;
      }
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key === "Tab") {
        setOpen(false);
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((current) => (current + 1) % options.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((current) => (current <= 0 ? options.length - 1 : current - 1));
        return;
      }
      if (event.key === "Home") {
        event.preventDefault();
        setActiveIndex(0);
        return;
      }
      if (event.key === "End") {
        event.preventDefault();
        setActiveIndex(options.length - 1);
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        const chosen = options[activeIndex];
        if (chosen) {
          onChange(chosen.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    }

    function handleScrollOrResize(event: Event) {
      if (event.type === "scroll" && event.target instanceof Node && menuRef.current?.contains(event.target)) {
        return;
      }
      const trigger = triggerRef.current;
      if (!trigger) {
        setOpen(false);
        return;
      }
      const rect = trigger.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      setMenuLayout(measureMenuLayout(trigger, ariaLabel));
    }

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [activeIndex, ariaLabel, isOpen, onChange, options]);

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (isOpen || disabled) {
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openMenu();
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={isOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
        aria-invalid={ariaInvalid}
        aria-label={ariaLabel}
        disabled={disabled}
        className={isOpen ? "select-trigger select-trigger-open" : "select-trigger"}
        onClick={() => {
          if (isOpen) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={selectedOption ? "select-trigger-text" : "select-trigger-text select-trigger-placeholder"}>
          {selectedOption ? selectedOption.label : placeholder ?? ""}
        </span>
        <svg
          className={isOpen ? "select-chevron select-chevron-open" : "select-chevron"}
          viewBox="0 0 20 20"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          aria-hidden="true"
        >
          <path d="M5.5 7.5 10 12l4.5-4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {isOpen &&
        menuLayout &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={menuLayout.listboxLabel}
            className="select-menu"
            style={{
              top: `${menuLayout.top}px`,
              left: `${menuLayout.left}px`,
              minWidth: `${menuLayout.minWidth}px`,
              maxWidth: `${menuLayout.maxWidth}px`,
              maxHeight: `${menuLayout.maxHeight}px`,
            }}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === activeIndex;
              return (
                <button
                  key={`${option.value}-${index}`}
                  ref={(element) => {
                    optionRefs.current[index] = element;
                  }}
                  id={`${listboxId}-opt-${index}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={[
                    "select-option",
                    isSelected ? "select-option-selected" : "",
                    isActive ? "select-option-active" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectOption(option)}
                >
                  <span className="select-option-label">{option.label}</span>
                  {isSelected && (
                    <svg
                      className="select-option-check"
                      viewBox="0 0 20 20"
                      width="15"
                      height="15"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      aria-hidden="true"
                    >
                      <path d="m4.5 10.5 3.5 3.5 7.5-8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
