(function () {
    document.getElementById("retry").addEventListener("click", function () { location.reload(); });
    var status = document.getElementById("status");
    function check() {
      fetch("/manifest.webmanifest?ping=" + Date.now(), { cache: "no-store" })
        .then(function (r) { if (r.ok) location.reload(); else throw 0; })
        .catch(function () { status.textContent = "Still offline · retrying every 5 seconds"; });
    }
    window.addEventListener("online", function () { location.reload(); });
    setInterval(check, 5000);
    setTimeout(check, 1500);
  })();
