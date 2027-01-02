import { ChevronDownIcon } from "@/components/icons";
import { SORT_OPTIONS, sortOption } from "@/lib/catalogue";
import styles from "./collection-toolbar.module.css";

/**
 * The sort menu. On a phone it is a chip at the start of the filter row, with
 * the real select unseen over the text: a phone zooms into any field whose own
 * text is under 16px, and 16px is too big for a chip.
 */
export function SortSelect({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className={styles.sort}>
      Sort
      <span className={styles.sortValue} aria-hidden="true">
        {sortOption(value).label}
        <ChevronDownIcon className="size-3" />
      </span>
      <select
        aria-label="Sort"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
