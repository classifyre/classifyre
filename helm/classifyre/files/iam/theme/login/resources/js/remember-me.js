(function () {
  "use strict";

  var STORAGE_KEY = "classifyre:iam:rememberMeUnchecked";

  function readUnchecked() {
    try {
      return window.sessionStorage.getItem(STORAGE_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function writeUnchecked(unchecked) {
    try {
      if (unchecked) {
        window.sessionStorage.setItem(STORAGE_KEY, "1");
      } else {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch (_) {
      // Ignore storage errors in strict privacy modes.
    }
  }

  function init() {
    var checkbox = document.getElementById("rememberMe");
    if (!checkbox || checkbox.tagName !== "INPUT" || checkbox.type !== "checkbox") {
      return;
    }

    var hasError = Boolean(
      document.querySelector('[role="alert"], .pf-m-danger, .alert-error')
    );

    if (!checkbox.checked && !hasError && !readUnchecked()) {
      checkbox.checked = true;
    }

    checkbox.addEventListener("change", function () {
      writeUnchecked(!checkbox.checked);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
