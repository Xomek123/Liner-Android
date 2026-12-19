package fun.tryliner.wrap;

final class PageBridge {

    private PageBridge() {
    }

    static final String CHECK_JS = """
            (function () {
              function done() {
                if (window.__linerCheckDone) return;
                window.__linerCheckDone = true;
                try { LinerAndroid.checkSolved(); } catch (e) {}
              }
              window.linerSolved = function () { done(); };
              window.linerFailed = function () {};
              window.linerExpired = function () {};

              window.addEventListener('message', function (event) {
                var data = event && event.data;
                if (data && data.source === 'liner-turnstile' && data.type === 'token' && data.token) done();
              });

              setInterval(function () {
                var field = document.querySelector('[name=cf-turnstile-response]');
                if (field && field.value) done();
              }, 500);
            })();
            """;
}
