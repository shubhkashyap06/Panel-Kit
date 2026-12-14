import type { Field } from '../types.js';

export interface StarterType {
  id: string;
  name: string;
  kind: 'collection' | 'single';
  description: string;
  fields: Field[];
}

const hero: StarterType = {
  id: 'hero', name: 'Hero banner', kind: 'single', description: 'The big banner at the top of the homepage.',
  fields: [
    { key: 'headline', label: 'Headline', type: 'text', required: true },
    { key: 'subheadline', label: 'Sub-headline', type: 'textarea' },
    { key: 'image', label: 'Background image', type: 'image' },
    { key: 'cta', label: 'Button', type: 'link' },
  ],
};

const announcements: StarterType = {
  id: 'announcements', name: 'Announcements', kind: 'collection', description: 'Short notices shown in a bar or ticker.',
  fields: [
    { key: 'text', label: 'Text', type: 'text', required: true },
    { key: 'link', label: 'Link', type: 'link' },
  ],
};

const faq: StarterType = {
  id: 'faq', name: 'FAQ', kind: 'collection', description: 'Questions and answers.',
  fields: [
    { key: 'question', label: 'Question', type: 'text', required: true },
    { key: 'answer', label: 'Answer', type: 'richtext', required: true },
  ],
};

const contact: StarterType = {
  id: 'contact', name: 'Contact details', kind: 'single', description: 'Phone, email, address and opening hours.',
  fields: [
    { key: 'phone', label: 'Phone', type: 'text' },
    { key: 'email', label: 'Email', type: 'text' },
    { key: 'address', label: 'Address', type: 'textarea' },
    { key: 'hours', label: 'Opening hours', type: 'list', fields: [
      { key: 'day', label: 'Day', type: 'text', required: true },
      { key: 'time', label: 'Time', type: 'text' },
    ] },
  ],
};

export const STARTERS: Record<string, { label: string; types: StarterType[] }> = {
  blank: { label: 'Blank', types: [] },
  business: {
    label: 'Business',
    types: [
      hero, announcements,
      { id: 'services', name: 'Services', kind: 'collection', description: 'What you offer.', fields: [
        { key: 'title', label: 'Title', type: 'text', required: true },
        { key: 'description', label: 'Description', type: 'textarea' },
        { key: 'image', label: 'Image', type: 'image' },
      ] },
      { id: 'testimonials', name: 'Testimonials', kind: 'collection', description: 'Quotes from happy customers.', fields: [
        { key: 'quote', label: 'Quote', type: 'textarea', required: true },
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'role', label: 'Role or company', type: 'text' },
        { key: 'photo', label: 'Photo', type: 'image' },
      ] },
      faq, contact,
    ],
  },
  school: {
    label: 'School',
    types: [
      hero,
      { id: 'notices', name: 'Notices', kind: 'collection', description: 'Scrolling notice board.', fields: [
        { key: 'text', label: 'Notice', type: 'text', required: true },
        { key: 'date', label: 'Date', type: 'date' },
        { key: 'link', label: 'Link', type: 'link' },
      ] },
      { id: 'news', name: 'News', kind: 'collection', description: 'Articles and updates.', fields: [
        { key: 'title', label: 'Title', type: 'text', required: true },
        { key: 'date', label: 'Date', type: 'date', required: true },
        { key: 'cover', label: 'Cover image', type: 'image' },
        { key: 'summary', label: 'Summary', type: 'textarea' },
        { key: 'body', label: 'Article', type: 'richtext' },
      ] },
      { id: 'events', name: 'Events', kind: 'collection', description: 'Upcoming events.', fields: [
        { key: 'title', label: 'Title', type: 'text', required: true },
        { key: 'date', label: 'Date', type: 'date', required: true },
        { key: 'location', label: 'Location', type: 'text' },
        { key: 'description', label: 'Description', type: 'textarea' },
      ] },
      { id: 'gallery', name: 'Gallery', kind: 'collection', description: 'Photo albums.', fields: [
        { key: 'title', label: 'Album title', type: 'text', required: true },
        { key: 'category', label: 'Category', type: 'select', options: ['Campus', 'Events', 'Sports', 'Activities', 'Achievements'] },
        { key: 'photos', label: 'Photos', type: 'gallery', required: true },
      ] },
      { id: 'faculty', name: 'Faculty', kind: 'collection', description: 'Teachers and staff.', fields: [
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'designation', label: 'Designation', type: 'text' },
        { key: 'department', label: 'Department', type: 'text' },
        { key: 'photo', label: 'Photo', type: 'image' },
      ] },
      contact,
    ],
  },
};
