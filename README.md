# mayimiao.com · 马一喵个人站点

<img src="./assets/banner.svg" width="100%" alt="banner" />

![HTML](https://img.shields.io/badge/HTML%2FCSS-static-E34F26?style=flat-square&logo=html5&logoColor=white) ![Vercel](https://img.shields.io/badge/deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white) ![Build](https://img.shields.io/badge/build-none-lightgrey?style=flat-square)

> 跨境投资与财富顾问站点：账户 · 税务 · 移居 · 期权工具。
> 纯静态 HTML + 一个 Serverless 数据接口，部署在 Vercel。

![首页](images/readme-home.png)

---

## 这个站有什么

| 页面 | 内容 |
|---|---|
| `index.html` | 首页 / 品牌与定位 |
| `about.html` | 关于我 |
| `accounts.html` | 境外账户体系：开户路径、适用人群、对比 |
| `tax.html` | 跨境税务：美股直投 / BVI 公司 / 香港架构对照 |
| `immigration.html` | 身份与移居规划 |
| `dao.html` | 家族信托与传承结构 |
| `options.html` | 期权策略手册（卖 Put / 备兑 / Collar） |
| `optionscanner.html` | 期权机会扫描器前端 |
| `riskquiz.html` | 风险承受力测评 |
| `posts/` | 研究文章：ROI、SEC 文件命名、BVI 税务、期权等 |

## 技术栈

- **纯静态**：HTML + CSS + 原生 JS，无构建步骤、无框架
- **一个 Serverless 接口**：`api/options.js`（Vercel Functions）为期权页提供行情快照
- **字体自托管**：Alibaba PuHuiTi 系列，`fonts/` 下 woff/woff2
- **部署**：Vercel，`vercel.json` 里配了缓存头与安全头

## 本地预览

```bash
# 任选一种静态服务器
python3 -m http.server 8080
# 或
npx serve .
```

然后打开 http://localhost:8080

> 页面里有些数据依赖 `api/options.js`，本地纯静态模式下该接口不可用，其余页面不受影响。

## 设计说明

- 深色 + 单一暖金强调色，信息密度高但保持留白
- 所有页面共享 `style.css`，无 CSS 框架
- 字体全部本地托管，不依赖外部 CDN（国内访问稳定）
- 移动端优先的响应式布局

## 目录

```
.
├── *.html              # 各内容页
├── css/style.css       # 全站样式
├── js/                 # main.js（交互） / content.js（内容渲染）
├── api/options.js      # 期权数据 Serverless 接口
├── data/               # 静态数据快照
├── fonts/              # 自托管字体
├── images/             # 图片与截图
├── posts/              # 研究文章
└── vercel.json         # 部署配置
```

## License

站点内容（文字、图片、品牌）版权归作者所有，未经许可不得转载或商用。
代码部分可参考学习。
