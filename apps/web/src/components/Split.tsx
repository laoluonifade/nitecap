import { Children, isValidElement, type ElementType, type ReactNode } from 'react';

/** Light-weight Fraunces span inside headings. */
export const Lite = ({ children }: { children: ReactNode }) => <span className="lite">{children}</span>;

/**
 * Heading whose words slide up out of a mask when it scrolls into view.
 * Strings are split into words; <Lite> keeps its weight; <br/> is kept.
 */
export function Split({ as: Tag = 'h2', children, className = '', ...rest }:
  { as?: ElementType; children: ReactNode; className?: string } & Record<string, unknown>) {
  let i = 0;
  const walk = (nodes: ReactNode): ReactNode[] =>
    Children.toArray(nodes).flatMap((node, n): ReactNode[] => {
      if (typeof node === 'string' || typeof node === 'number') {
        return String(node).split(/(\s+)/).filter(Boolean).map((t, k) =>
          /^\s+$/.test(t) ? ' ' : (
            <span className="w" key={`${n}-${k}`}>
              <span style={{ '--i': i++ } as React.CSSProperties}>{t}</span>
            </span>
          ));
      }
      if (isValidElement<{ children?: ReactNode }>(node) && node.type === Lite) {
        return [<span className="lite" key={n}>{walk(node.props.children)}</span>];
      }
      return [node];
    });
  return <Tag className={`split ${className}`} {...rest}>{walk(children)}</Tag>;
}
