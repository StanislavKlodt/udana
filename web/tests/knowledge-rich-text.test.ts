import assert from 'node:assert/strict';
import {cleanRichText,richTextPlain} from '../lib/rich-text';
const html=cleanRichText('Первая строка<div>Вторая строка</div><div><br></div><div>Третья строка</div><script>bad()</script><a href="javascript:bad()" onclick="bad()">Ссылка</a>');
assert(html.includes('<p>Вторая строка</p>'));
assert(html.includes('<p><br /></p>'));
assert(!html.includes('script'));assert(!html.includes('onclick'));assert(!html.includes('javascript:'));
assert(richTextPlain(html).includes('Вторая строка\n'));
console.log('PASS: browser paragraph boundaries survive rich-text sanitization; executable content removed.');
