// jsdom has no matchMedia; tinymce (imported by react-invenio-forms) calls it on import
window.matchMedia =
  window.matchMedia ||
  (() => ({ matches: false, addListener() {}, removeListener() {} }));
