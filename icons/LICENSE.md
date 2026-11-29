# Icon động useAnimations

Các tệp `*.json` trong thư mục này là icon Lottie lấy từ <https://useanimations.com/icons/>:

| Tệp | Dùng ở đâu trên trang |
|---|---|
| `bookmark.json` | nút **Đánh dấu** trên thanh công cụ |
| `checkmark.json` | dấu tick khi trả lời **Đúng** trong quiz |
| `volume.json` | nút **nghe phát âm** (chạy khi bấm) |
| `loading.json` | lúc **đang tải ghi chú** |

Giấy phép: **MIT** — “The useAnimations icons and the react-useanimations package are released under the MIT license.”
(<https://useanimations.com/licensing>). Ghi nguồn không bắt buộc; trang có dòng “Icon động: useAnimations (giấy phép MIT)” ở cuối.

```
MIT License — Copyright (c) useAnimations

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of
the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

Thêm icon khác: tải `https://useanimations.com/icons/<tên>.json` vào thư mục này, dùng trong code bằng `uaMount(phần_tử, "<tên>")`,
rồi chạy `node build-icons.mjs` và `node build-index.mjs`.
