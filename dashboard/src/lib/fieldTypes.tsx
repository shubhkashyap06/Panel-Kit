import {
  AlignLeft, Blocks, Calendar, Fingerprint, FileText, Globe, Hash, Image, Images, Link2, List, ListChecks,
  ListTree, Palette, Pilcrow, SquareStack, ToggleLeft, Type, Youtube,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { FieldType } from './types';

export const FIELD_TYPE_META: Record<FieldType, { label: string; description: string; icon: ReactNode }> = {
  text: { label: 'Short text', description: 'Titles, names, short lines', icon: <Type /> },
  textarea: { label: 'Long text', description: 'Plain paragraphs, summaries', icon: <AlignLeft /> },
  richtext: { label: 'Rich text', description: 'Formatted text with headings and links', icon: <Pilcrow /> },
  number: { label: 'Number', description: 'Prices, counts, years', icon: <Hash /> },
  boolean: { label: 'Yes / No', description: 'A simple on/off switch', icon: <ToggleLeft /> },
  date: { label: 'Date', description: 'Event dates, deadlines', icon: <Calendar /> },
  image: { label: 'Image', description: 'One picture with a description', icon: <Image /> },
  gallery: { label: 'Gallery', description: 'Several pictures in order', icon: <Images /> },
  link: { label: 'Link / Button', description: 'Text plus a web address', icon: <Link2 /> },
  select: { label: 'Choice', description: 'Pick one from a fixed list', icon: <ListChecks /> },
  list: { label: 'Repeating group', description: 'A list of items with their own fields', icon: <ListTree /> },
  url: { label: 'Web address', description: 'A link on its own, like a page or map URL', icon: <Globe /> },
  strings: { label: 'List of lines', description: 'Bullet points, tags, short lines', icon: <List /> },
  group: { label: 'Group', description: 'Several fields kept together', icon: <SquareStack /> },
  blocks: { label: 'Page sections', description: 'Flexible sections of different kinds', icon: <Blocks /> },
  color: { label: 'Colour', description: 'A colour from the site palette', icon: <Palette /> },
  youtube: { label: 'YouTube video', description: 'Paste a YouTube link', icon: <Youtube /> },
  file: { label: 'Document', description: 'A PDF or other download', icon: <FileText /> },
  id: { label: 'Identifier', description: 'A stable ID, filled in automatically', icon: <Fingerprint /> },
};

/** Types whose structure the visual schema editor cannot edit safely (created by import). */
export const ADVANCED_FIELD_TYPES = new Set<FieldType>(['group', 'blocks', 'id', 'color']);

export const FIELD_TYPE_ORDER: FieldType[] = [
  'text', 'textarea', 'richtext', 'image', 'gallery', 'file', 'link', 'url', 'youtube',
  'date', 'number', 'boolean', 'select', 'strings', 'list',
];
