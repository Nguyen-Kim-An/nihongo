# vendor/notes-libs.js

File đóng gói sẵn các thư viện cho tab **Ghi chú buổi học** (không sửa tay):

- TipTap **2.27.3** (`@tiptap/core`, `@tiptap/pm`, `starter-kit`, `underline`, `text-style`, `color`, `highlight`, `image`, `link`, `placeholder`, `table`, `table-row`, `table-cell`, `table-header`)
- `@supabase/supabase-js` **2.119.0**

Đóng gói bằng esbuild 0.24.2, định dạng ES module, đã thu gọn; giấy phép của từng thư viện (MIT) nằm ở cuối file.

Cách đóng gói lại (khi cần nâng phiên bản):

```
npm i --save-exact @tiptap/core@2.27.3 @tiptap/pm@2.27.3 @tiptap/starter-kit@2.27.3 … @supabase/supabase-js@2.119.0 esbuild@0.24.2
npx esbuild entry.js --bundle --format=esm --minify --target=es2020 --legal-comments=eof --outfile=vendor/notes-libs.js
```

`entry.js` chỉ gồm các dòng `export { … } from "<gói>"` tương ứng với danh sách trên.
