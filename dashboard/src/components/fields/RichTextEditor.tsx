import Link from '@tiptap/extension-link';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, Redo2, Undo2, Unlink,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

function ToolButton({
  onClick, active, label, children, disabled,
}: { onClick: () => void; active?: boolean; label: string; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid size-7 place-items-center rounded-md text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink disabled:opacity-40 [&_svg]:size-[15px]',
        active && 'bg-ink/[0.08] text-ink',
      )}
    >
      {children}
    </button>
  );
}

function LinkBar({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [url, setUrl] = useState<string>(editor.getAttributes('link').href ?? 'https://');
  const apply = () => {
    const v = url.trim();
    if (!v || v === 'https://') editor.chain().focus().unsetLink().run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: v }).run();
    onDone();
  };
  return (
    <div className="flex items-center gap-2 border-b border-line/[0.07] px-2 py-1.5">
      <input
        autoFocus
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); apply(); }
          if (e.key === 'Escape') onDone();
        }}
        placeholder="https://example.com"
        className="h-7 flex-1 rounded bg-transparent px-1.5 text-sm outline-none placeholder:text-ink-3"
      />
      <button type="button" className="h-6 rounded px-2 text-xs font-medium hover:bg-ink/[0.06]" onClick={apply}>Apply</button>
    </div>
  );
}

export function RichTextEditor({
  value, onChange, id, invalid,
}: { value: string; onChange: (html: string) => void; id?: string; invalid?: boolean }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, codeBlock: false }),
      Link.configure({ openOnClick: false, autolink: true, protocols: ['mailto', 'tel'] }),
    ],
    content: value || '',
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
    editorProps: { attributes: { class: 'prose-pk px-3 py-2.5', ...(id ? { id } : {}) } },
  });

  // Keep in sync when the value changes from outside (e.g. restoring a version).
  useEffect(() => {
    if (editor && (value || '') !== (editor.isEmpty ? '' : editor.getHTML())) {
      editor.commands.setContent(value || '', false);
    }
  }, [value, editor]);

  if (!editor) return <div className="h-[180px] rounded-md bg-surface shadow-card" />;

  return (
    <div
      className={cn(
        'overflow-hidden rounded-md bg-surface shadow-card focus-within:shadow-[0_0_0_1px_hsl(var(--accent)/0.6),0_0_0_4px_hsl(var(--accent)/0.12)]',
        invalid && 'shadow-[0_0_0_1px_hsl(var(--danger)/0.7)]',
      )}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-line/[0.07] bg-sunken/60 px-1.5 py-1">
        <ToolButton label="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold /></ToolButton>
        <ToolButton label="Italic" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic /></ToolButton>
        <span className="mx-1 h-4 w-px bg-line/10" />
        <ToolButton label="Heading" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 /></ToolButton>
        <ToolButton label="Subheading" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 /></ToolButton>
        <ToolButton label="Bulleted list" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}><List /></ToolButton>
        <ToolButton label="Numbered list" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered /></ToolButton>
        <ToolButton label="Quote" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote /></ToolButton>
        <span className="mx-1 h-4 w-px bg-line/10" />
        <ToolButton label="Add link" active={editor.isActive('link')} onClick={() => setLinkOpen((o) => !o)}><Link2 /></ToolButton>
        {editor.isActive('link') && (
          <ToolButton label="Remove link" onClick={() => editor.chain().focus().unsetLink().run()}><Unlink /></ToolButton>
        )}
        <span className="ml-auto" />
        <ToolButton label="Undo" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo2 /></ToolButton>
        <ToolButton label="Redo" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo2 /></ToolButton>
      </div>
      {linkOpen && <LinkBar editor={editor} onDone={() => setLinkOpen(false)} />}
      <EditorContent editor={editor} />
    </div>
  );
}
