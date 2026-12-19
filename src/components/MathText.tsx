import { useMemo } from 'react';
import { renderMathText } from '../utils/mathText';

export function MathText({ children, text }: { children?: string; text?: string }) {
  const content = text ?? children ?? '';
  const html = useMemo(() => renderMathText(content), [content]);
  return <span className="math-text" dangerouslySetInnerHTML={{ __html: html }} />;
}
