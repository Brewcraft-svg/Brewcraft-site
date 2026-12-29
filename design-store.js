/* Brewcraft — keeps a cup design on the customer's own device (IndexedDB), and carries it from the designer to checkout */
(function () {
  'use strict';
  function open() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no storage')); return; }
      var r = indexedDB.open('brewcraft', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
    });
  }
  function run(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('kv', mode);
        var req = fn(tx.objectStore('kv'));
        tx.oncomplete = function () { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = function () { db.close(); reject(tx.error); };
      });
    });
  }
  window.BCStore = {
    get: function (k) { return run('readonly', function (s) { return s.get(k); }); },
    set: function (k, v) { return run('readwrite', function (s) { return s.put(v, k); }); },
    del: function (k) { return run('readwrite', function (s) { return s.delete(k); }); }
  };
})();
