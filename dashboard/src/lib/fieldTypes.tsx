import {
  AlignLeft, Calendar, Hash, Image, Images, Link2, ListChecks, ListTree, Pilcrow, ToggleLeft, Type,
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
};

export const FIELD_TYPE_ORDER: FieldType[] = [
  'text', 'textarea', 'richtext', 'image', 'gallery', 'link', 'date', 'number', 'boolean', 'select', 'list',
];
