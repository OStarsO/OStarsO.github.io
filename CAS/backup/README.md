# backup/ — 历史快照（不参与运行）

这里放的是开发过程中留下的旧版本，**运行项目完全不需要它们**，随时可以整目录删除。

| 文件 | 说明 |
|------|------|
| `点名.txt` | 最初的单文件版本（1.6 MB，HTML+CSS+JS 全内联） |
| `index.bak.pre-split.html` | 拆分成 `index.html / styles.css / app.js` 之前的单文件版本 |
| `index.bak.pre-points.html` | 加积分系统之前的版本 |
| `index.bak.pre-seat2.html` + `app.bak.pre-seat2.js` + `styles.bak.pre-seat2.css` | 座位表 v2（固定 5×10）时代的三件套 |

需要回滚时，把对应文件复制回根目录同名文件即可（`*.bak.pre-seat2.*` 要改成 `index.html / app.js / styles.css`）。
