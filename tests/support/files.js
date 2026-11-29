// Small in-memory files for upload tests, in the shape page.setInputFiles()
// and Playwright's multipart requests accept.

// Smallest valid images: a 1x1 pixel JPEG and PNG.
const JPEG_BYTES = Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64'
);
const PNG_BYTES = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64'
);
const GIF_BYTES = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

const jpeg = (name = 'photo.jpg') => ({ name, mimeType: 'image/jpeg', buffer: JPEG_BYTES });
const png = (name = 'photo.png') => ({ name, mimeType: 'image/png', buffer: PNG_BYTES });
const gif = (name = 'animation.gif') => ({ name, mimeType: 'image/gif', buffer: GIF_BYTES });
const pdf = (name = 'document.pdf') => ({ name, mimeType: 'application/pdf', buffer: PDF_BYTES });
const empty = (name = 'empty.jpg') => ({ name, mimeType: 'image/jpeg', buffer: Buffer.alloc(0) });

// A JPEG of the given size in megabytes: a valid header followed by padding.
const largeJpeg = (megabytes, name = 'large.jpg') => ({
    name,
    mimeType: 'image/jpeg',
    buffer: Buffer.concat([JPEG_BYTES, Buffer.alloc(megabytes * 1024 * 1024)])
});

module.exports = { jpeg, png, gif, pdf, empty, largeJpeg };
