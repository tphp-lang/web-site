/* TinyPHP 官网交互补齐：主题切换 / 导航态 / 文档目录（bunny-ui 组件粘合层） */
(function () {
    'use strict';

    var THEME_KEY = 'tphp-theme';

    function store(key, value) {
        try { localStorage.setItem(key, value); } catch (e) { /* 隐私模式下忽略 */ }
    }

    function read(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }

    /* ---------- 主题切换（脚本在 head，事件委托不依赖 DOM 就绪） ---------- */
    document.addEventListener('click', function (e) {
        var btn = e.target.closest('#mode-btn');
        if (!btn) return;
        var dark = !document.documentElement.classList.contains('dark');
        document.documentElement.classList.toggle('dark', dark);
        store(THEME_KEY, dark ? 'dark' : 'light');
        if (window.bny && typeof bny.alert === 'function') {
            bny.alert(dark ? '已切换至暗色模式' : '已切换至亮色模式');
        }
    });

    function init() {
        /* ---------- 顶部导航当前项 ---------- */
        var path = location.pathname.replace(/\/+$/, '') || '/';
        document.querySelectorAll('[data-nav]').forEach(function (a) {
            var target = a.getAttribute('data-nav');
            if ((target === '/' && path === '/') || (target !== '/' && path.indexOf(target) === 0)) {
                a.classList.add('active');
            }
        });

        var sidebar = document.querySelector('.docs-sidebar');
        if (sidebar) initDocs(sidebar);
        initExamples();

        // 用户未显式选择时按本地时间自动切换：白天(6:00-18:59)高亮，夜间暗黑。
        // 每分钟核对一次——长开页面跨昼夜也能跟随；手动切换过（localStorage 有值）则不再干预
        function autoTheme() {
            if (read(THEME_KEY) === 'light' || read(THEME_KEY) === 'dark') return;
            var h = new Date().getHours();
            var dark = !(h >= 6 && h < 19);
            if (document.documentElement.classList.contains('dark') !== dark) {
                document.documentElement.classList.toggle('dark', dark);
            }
        }
        autoTheme();
        setInterval(autoTheme, 60000);
    }

    // markdown 扩展输出的 pre 携带 mode/lang 旧属性，
    // bny-code 读取的是 code-mode/code-lang —— 此处用 Prism 直接补高亮
    function highlightMarkdownCode(root) {
        if (!window.Prism) return;
        var alias = { sh: 'bash', shell: 'bash', console: 'bash' };
        root.querySelectorAll('pre[mode="prismjs"]').forEach(function (pre) {
            var code = pre.querySelector('code');
            if (!code || code.getAttribute('data-highlighted')) return;
            var lang = alias[pre.getAttribute('lang')] || pre.getAttribute('lang') || '';
            if (!lang || !Prism.languages[lang]) return;
            code.innerHTML = Prism.highlight(code.textContent, Prism.languages[lang], lang);
            code.setAttribute('data-highlighted', 'yes');
        });
    }

    function initDocs(sidebar) {
        var links = Array.prototype.slice.call(sidebar.querySelectorAll('[data-slug]'));

        function activate(slug) {
            links.forEach(function (a) {
                a.classList.toggle('active', a.getAttribute('data-slug') === slug);
            });
            if (location.hash !== '#' + slug) {
                history.replaceState(null, '', location.pathname + '#' + slug);
            }
        }

        links.forEach(function (a) {
            a.addEventListener('click', function () {
                activate(a.getAttribute('data-slug'));
            });
        });

        var initial = location.hash.replace('#', '') || 'guide';
        if (!links.some(function (a) { return a.getAttribute('data-slug') === initial; })) {
            initial = 'guide';
        }
        var target = links.filter(function (a) { return a.getAttribute('data-slug') === initial; })[0];
        var booted = false;
        function boot() {
            if (booted || !target) return;
            booted = true;
            // 以链接为 source 发起请求，保留 hx-ext="bny-md" 的响应转换
            if (window.htmx && typeof htmx.ajax === 'function') {
                htmx.ajax('GET', target.getAttribute('hx-get'), {
                    target: '#docs-view', swap: 'innerHTML', source: target
                });
            } else {
                target.click();
            }
        }
        // htmx 处理到该链接时立即加载；兜底定时器应对事件错失
        document.body.addEventListener('htmx:load', function (e) {
            if (e.target === target) boot();
        });
        setTimeout(boot, 600);

        // 移动端：用 bny-page 弹出目录
        var toggle = document.getElementById('docs-menu-toggle');
        if (toggle) {
            toggle.addEventListener('click', function () {
                // 补回 .docs-sidebar 容器，让侧栏链接样式在弹窗内生效；
                // 弹窗宽度贴近手机屏幕、高度自适应，内容区可滚动
                var dir = '<div class="docs-sidebar">' + sidebar.innerHTML + '</div>';
                var page = bny.page(dir, {
                    title: '文档目录',
                    width: Math.min(360, window.innerWidth - 32) + 'px',
                    height: Math.round(window.innerHeight * 0.78) + 'px'
                });
                htmx.process(page);
                page.addEventListener('click', function (e) {
                    var a = e.target.closest('[data-slug]');
                    if (a) {
                        activate(a.getAttribute('data-slug'));
                        setTimeout(function () {
                            var close = page.querySelector('.close-btn, [class*="close"]');
                            if (close) close.click();
                        }, 40);
                    }
                });
            });
        }

        // 响应交换后同步目录高亮并补代码高亮
        document.body.addEventListener('htmx:afterSwap', function (e) {
            if (e.detail && e.detail.target && e.detail.target.id === 'docs-view') {
                var reqSlug = (e.detail.requestConfig && e.detail.requestConfig.path) || '';
                var slug = reqSlug.split('/').pop().replace(/\.md$/, '');
                if (slug) activate(slug);
                // bny-code 在 afterSwap 之后才生成 code 节点，稍等一拍再补高亮
                var view = e.detail.target;
                setTimeout(function () { highlightMarkdownCode(view); }, 60);
                setTimeout(function () { highlightMarkdownCode(view); }, 220);
            }
        });

        // 兜底：pre 节点处理完成后立即尝试（错过 afterSwap 时序也能补上）
        document.body.addEventListener('htmx:afterProcessNode', function (e) {
            var t = e.target;
            if (t && t.tagName === 'PRE' && t.closest && t.closest('#docs-view')) {
                setTimeout(function () { highlightMarkdownCode(t.closest('#docs-view')); }, 40);
            }
        });
    }

    function initExamples() {
        var links = Array.prototype.slice.call(document.querySelectorAll('[data-example]'));
        if (!links.length) return;

        function activate(slug) {
            links.forEach(function (a) {
                a.classList.toggle('active', a.getAttribute('data-example') === slug);
            });
            if (location.hash !== '#' + slug) {
                history.replaceState(null, '', location.pathname + '#' + slug);
            }
        }

        links.forEach(function (a) {
            a.addEventListener('click', function () {
                activate(a.getAttribute('data-example'));
            });
        });

        var initial = location.hash.replace('#', '') || 'hello';
        if (!links.some(function (a) { return a.getAttribute('data-example') === initial; })) {
            initial = 'hello';
        }
        var target = links.filter(function (a) { return a.getAttribute('data-example') === initial; })[0];
        var booted = false;
        function boot() {
            if (booted || !target) return;
            booted = true;
            if (window.htmx && typeof htmx.ajax === 'function') {
                htmx.ajax('GET', target.getAttribute('hx-get'), {
                    target: '#example-view', swap: 'innerHTML', source: target
                });
            } else {
                target.click();
            }
        }
        document.body.addEventListener('htmx:load', function (e) {
            if (e.target === target) boot();
        });
        setTimeout(boot, 600);

        document.body.addEventListener('htmx:afterSwap', function (e) {
            if (e.detail && e.detail.target && e.detail.target.id === 'example-view') {
                var reqSlug = (e.detail.requestConfig && e.detail.requestConfig.path) || '';
                var slug = reqSlug.split('/').pop();
                if (slug) activate(slug);
                var view = e.detail.target;
                setTimeout(function () { highlightMarkdownCode(view); }, 60);
                setTimeout(function () { highlightMarkdownCode(view); }, 220);
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
