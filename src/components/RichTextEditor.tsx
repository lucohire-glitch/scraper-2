import React, { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, Color, FontFamily, FontSize } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, List, ListOrdered, Quote, Minus,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, Link2, Image as ImageIcon, Undo2, Redo2, RemoveFormatting, Highlighter,
} from 'lucide-react';
import { adminUploadImage } from '../api';
import { EDITOR_FONTS, EDITOR_FONT_SIZES } from '../utils/richText';
import './RichContent.css';

interface RichTextEditorProps {
  /** Initial HTML. To load different content, remount with a new `key`. */
  initialHtml: string;
  onChange: (html: string) => void;
  /** Reports whether images are still being uploaded (so the parent can block Save) */
  onBusyChange?: (busy: boolean) => void;
  onError?: (message: string) => void;
}

const isImageFile = (f: File) => /^image\/(png|jpe?g|gif|webp)$/i.test(f.type);

export default function RichTextEditor({ initialHtml, onChange, onBusyChange, onError }: RichTextEditorProps) {
  const [pending, setPending] = useState(0);
  const pendingRef = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const editorRef = useRef<any>(null);
  const convertingRef = useRef(false);

  const bump = (d: number) => {
    pendingRef.current += d;
    setPending(pendingRef.current);
    onBusyChange?.(pendingRef.current > 0);
  };

  const uploadFile = async (file: File | Blob): Promise<string | null> => {
    bump(1);
    try {
      return await adminUploadImage(file);
    } catch (e: any) {
      onError?.(e.message || 'Image upload failed');
      return null;
    } finally {
      bump(-1);
    }
  };

  const insertFiles = async (files: File[]) => {
    for (const f of files) {
      const url = await uploadFile(f);
      if (url && editorRef.current) editorRef.current.chain().focus().setImage({ src: url }).run();
    }
  };

  /** Images pasted from Word / web pages arrive as data: URLs -> upload them and swap in the permanent URL */
  const convertDataImages = async () => {
    const ed = editorRef.current;
    if (!ed || convertingRef.current) return;
    const srcs = new Set<string>();
    ed.state.doc.descendants((node: any) => {
      if (node.type.name === 'image' && /^data:image\//i.test(node.attrs.src || '')) srcs.add(node.attrs.src);
    });
    if (!srcs.size) return;
    convertingRef.current = true;
    try {
      for (const src of srcs) {
        let url: string | null = null;
        try {
          const blob = await (await fetch(src)).blob();
          url = await uploadFile(blob);
        } catch { /* ignore unreadable image */ }
        if (!url) continue;
        const e = editorRef.current;
        if (!e) break;
        e.state.doc.descendants((node: any, pos: number) => {
          if (node.type.name === 'image' && node.attrs.src === src) {
            e.view.dispatch(e.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: url }));
          }
        });
      }
    } finally {
      convertingRef.current = false;
    }
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Image.configure({ inline: true, allowBase64: true }),
    ],
    content: initialHtml,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: 'rich-content' },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files || []).filter(isImageFile);
        if (files.length) {
          event.preventDefault();
          insertFiles(files);
          return true;
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = Array.from((event as DragEvent).dataTransfer?.files || []).filter(isImageFile);
        if (files.length) {
          event.preventDefault();
          insertFiles(files);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      onChange(html);
      if (html.includes('data:image/')) convertDataImages();
    },
  });

  useEffect(() => {
    editorRef.current = editor;
    return () => { editorRef.current = null; };
  }, [editor]);

  if (!editor) return null;

  const Btn = ({ onClick, active, disabled, title, children }: { onClick: () => void; active?: boolean; disabled?: boolean; title: string; children: React.ReactNode }) => (
    <button
      type="button"
      className={`tb-btn ${active ? 'active' : ''}`}
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );

  const textStyleAttrs = editor.getAttributes('textStyle');
  const headingValue = editor.isActive('heading', { level: 1 }) ? 'h1' : editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : 'p';

  const setLink = () => {
    const prev = editor.getAttributes('link').href || '';
    const url = window.prompt('Link URL (https://...). Leave empty to remove the link.', prev);
    if (url === null) return;
    if (url.trim() === '') { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
    if (!/^(https?:\/\/|mailto:|tel:)/i.test(url.trim())) { onError?.('Link must start with https://, mailto: or tel:'); return; }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  return (
    <div style={{ border: '1.4px solid #E6E3F7', borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
      <div className="rich-toolbar" role="toolbar" aria-label="Text formatting">
        <div className="tb-group">
          <Btn title="Undo" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}><Undo2 size={15} /></Btn>
          <Btn title="Redo" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}><Redo2 size={15} /></Btn>
        </div>

        <div className="tb-group">
          <select
            className="tb-select"
            title="Text style"
            value={headingValue}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'p') editor.chain().focus().setParagraph().run();
              else editor.chain().focus().setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run();
            }}
          >
            <option value="p">Paragraph</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
          </select>
          <select
            className="tb-select"
            title="Font"
            value={textStyleAttrs.fontFamily || ''}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) editor.chain().focus().unsetFontFamily().run();
              else editor.chain().focus().setFontFamily(v).run();
            }}
          >
            <option value="">Default font</option>
            {EDITOR_FONTS.map((f) => (
              <option key={f.label} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
            ))}
          </select>
          <select
            className="tb-select"
            style={{ maxWidth: 80 }}
            title="Font size"
            value={textStyleAttrs.fontSize || ''}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) editor.chain().focus().unsetFontSize().run();
              else editor.chain().focus().setFontSize(v).run();
            }}
          >
            <option value="">Size</option>
            {EDITOR_FONT_SIZES.map((s) => <option key={s} value={s}>{s.replace('px', '')}</option>)}
          </select>
        </div>

        <div className="tb-group">
          <Btn title="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={15} /></Btn>
          <Btn title="Italic" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={15} /></Btn>
          <Btn title="Underline" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon size={15} /></Btn>
          <Btn title="Strikethrough" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={15} /></Btn>
          <label title="Text color" style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            <input
              type="color"
              aria-label="Text color"
              value={/^#[0-9a-f]{6}$/i.test(textStyleAttrs.color || '') ? textStyleAttrs.color : '#181b24'}
              onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
            />
          </label>
          <label title="Highlight color" style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            <Highlighter size={14} />
            <input
              type="color"
              aria-label="Highlight color"
              defaultValue="#fff3a3"
              onChange={(e) => editor.chain().focus().setHighlight({ color: e.target.value }).run()}
            />
          </label>
        </div>

        <div className="tb-group">
          <Btn title="Align left" active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()}><AlignLeft size={15} /></Btn>
          <Btn title="Align center" active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()}><AlignCenter size={15} /></Btn>
          <Btn title="Align right" active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()}><AlignRight size={15} /></Btn>
          <Btn title="Justify" active={editor.isActive({ textAlign: 'justify' })} onClick={() => editor.chain().focus().setTextAlign('justify').run()}><AlignJustify size={15} /></Btn>
        </div>

        <div className="tb-group">
          <Btn title="Bullet list" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={15} /></Btn>
          <Btn title="Numbered list" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={15} /></Btn>
          <Btn title="Quote" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote size={15} /></Btn>
          <Btn title="Divider line" onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus size={15} /></Btn>
        </div>

        <div className="tb-group">
          <Btn title="Insert / edit link" active={editor.isActive('link')} onClick={setLink}><Link2 size={15} /></Btn>
          <Btn title="Insert image (you can also paste or drag & drop images)" onClick={() => fileInput.current?.click()}><ImageIcon size={15} /></Btn>
          <Btn title="Clear formatting" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}><RemoveFormatting size={15} /></Btn>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              const files = Array.from(e.target.files || []).filter(isImageFile);
              e.target.value = '';
              if (files.length) insertFiles(files);
            }}
          />
        </div>

        {pending > 0 && <span style={{ fontSize: 12.5, color: '#5B21D6', fontWeight: 600 }}>Uploading image…</span>}
      </div>

      <div className="rich-editor-surface" onClick={() => editor.chain().focus().run()}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
