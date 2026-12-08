import React from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Provider-authored markdown. Raw HTML is skipped and images are never fetched. */
export default function Doc({body}: {body: string}) {
  return <div className="doc"><Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
    img: () => <em>Image reference · open the original attachment to inspect it.</em>,
    a: ({children, ...props}) => <a {...props} target="_blank" rel="noreferrer" className="link">{children}</a>,
  }}>{body}</Markdown></div>;
}
