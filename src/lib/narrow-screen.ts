// 狭い画面（スマホの配置を使う画面）の条件。高さも見るのは、スマホを横にすると幅が 768px を超えるため。
// globals.css の narrow: も同じ条件にそろえる（narrow-screen.test.ts で確かめている）。
export const NARROW_QUERY = "(max-width: 767.98px), (max-height: 499.98px)";
