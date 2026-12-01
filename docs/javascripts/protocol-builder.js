/* Interactive MRI sequence picker for the 3T MRI Sequences page
 * (docs/mrc/3T-mri-sequences.md). Lets a visitor click sequence cards to
 * build a protocol, shown with a running total scanner time in the summary
 * panel at the top of the page. Each selected sequence is expandable in the
 * summary list to show its use-case info, and can be removed with its "✕"
 * button. A free-text card lets visitors add their own custom timed item
 * (with an optional details note), also shown expandable in the summary
 * list when a note was given. Rows in the summary list can be dragged
 * (via the "⠿" handle) to reorder the protocol.
 *
 * The protocol is kept as a single ordered array of entries (`order`),
 * persisted in localStorage, which is the source of truth for both which
 * sequences are included and the order they're displayed/dragged into.
 * Works with MkDocs Material instant navigation via document$.subscribe().
 */
(function () {
  "use strict";

  var ORDER_KEY = "cir-protocol-builder-order";

  function loadOrder() {
    try {
      var raw = window.localStorage.getItem(ORDER_KEY);
      var items = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(items)) return [];
      return items.filter(function (entry) {
        return entry && (entry.kind === "card" || entry.kind === "custom") && entry.id;
      });
    } catch (e) {
      return [];
    }
  }

  function saveOrder(order) {
    try {
      window.localStorage.setItem(ORDER_KEY, JSON.stringify(order));
    } catch (e) {
      /* ignore (private browsing, storage disabled, quota, etc.) */
    }
  }

  function formatDuration(totalSeconds) {
    var m = Math.floor(totalSeconds / 60);
    var s = totalSeconds % 60;
    if (totalSeconds <= 0) return "0 min";
    return s === 0 ? m + " min" : m + " min " + s + " s";
  }

  /* Parse a duration typed as "4:46", "4.46", "4,46" (minutes + seconds,
   * using ":", "." or "," as the separator) or a bare number of minutes
   * (e.g. "10"). Returns the total in seconds, or 0 if unparseable. */
  function parseDuration(raw) {
    var str = (raw || "").trim();
    if (!str) return 0;

    var parts = str.split(/[:.,]/);
    var minutes = parseInt(parts[0], 10);
    if (isNaN(minutes) || minutes < 0) minutes = 0;

    var seconds = 0;
    if (parts.length > 1) {
      seconds = parseInt(parts[1], 10);
      if (isNaN(seconds) || seconds < 0) seconds = 0;
    }

    return minutes * 60 + seconds;
  }

  function init() {
    var wrapper = document.getElementById("protocol-builder");
    if (!wrapper) return;

    var cards = Array.prototype.slice.call(
      document.querySelectorAll(".sequence-card:not(.sequence-card--custom)")
    );
    if (!cards.length) return;

    var cardsById = {};
    cards.forEach(function (card) {
      cardsById[card.getAttribute("data-id")] = card;
    });

    var list = document.getElementById("protocol-list");
    var empty = document.getElementById("protocol-empty");
    var totalEl = document.getElementById("protocol-total");
    var clearBtn = document.getElementById("protocol-clear");

    var nameInput = document.getElementById("custom-sequence-name");
    var durationInput = document.getElementById("custom-sequence-duration");
    var infoInput = document.getElementById("custom-sequence-info");
    var addBtn = document.getElementById("custom-sequence-add");

    var order = loadOrder();
    var customCounter = 0;
    var draggedLi = null;

    function isCardIncluded(id) {
      return order.some(function (entry) {
        return entry.kind === "card" && entry.id === id;
      });
    }

    function removeEntry(kind, id) {
      order = order.filter(function (entry) {
        return !(entry.kind === kind && entry.id === id);
      });
      saveOrder(order);
      render();
    }

    function clearList() {
      Array.prototype.slice.call(list.querySelectorAll(".protocol-builder-item")).forEach(function (li) {
        li.remove();
      });
    }

    // Drag handle shown at the start of every row.
    function buildDragHandle() {
      var handle = document.createElement("span");
      handle.className = "protocol-builder-item-drag";
      handle.setAttribute("aria-hidden", "true");
      handle.title = "Drag to reorder";
      handle.textContent = "⠿";
      return handle;
    }

    // Dot + name, wrapped so the name text can ellipsis-truncate instead of
    // forcing the row (and the whole list) to overflow horizontally when a
    // name is long.
    function buildNameSpan(category, name) {
      var nameSpan = document.createElement("span");
      nameSpan.className = "protocol-builder-item-name";

      var dot = document.createElement("span");
      dot.className = "pb-legend-dot pb-legend-dot--" + category;
      nameSpan.appendChild(dot);

      var nameText = document.createElement("span");
      nameText.className = "protocol-builder-item-name-text";
      nameText.textContent = name;
      nameSpan.appendChild(nameText);

      return nameSpan;
    }

    // A small "remove" button. Clicking it must not also toggle the
    // surrounding <details> open/closed when the row is a <summary>, or
    // start a drag.
    function buildRemoveButton(label, onRemove) {
      var removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "protocol-builder-item-remove";
      removeBtn.setAttribute("aria-label", "Remove " + label);
      removeBtn.title = "Remove from protocol";
      removeBtn.textContent = "✕";
      removeBtn.draggable = false;
      removeBtn.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        onRemove();
      });
      return removeBtn;
    }

    function buildSequenceRow(card, category, id) {
      var nameEl = card.querySelector(".sequence-card-name");
      var timeEl = card.querySelector(".sequence-card-time");
      var infoEl = card.querySelector(".sequence-card-usecase");
      var name = nameEl ? nameEl.textContent : "";

      var li = document.createElement("li");
      li.className = "protocol-builder-item";
      li.setAttribute("data-category", category);
      li.setAttribute("data-entry-kind", "card");
      li.setAttribute("data-entry-id", id);
      li.draggable = true;

      var details = document.createElement("details");
      details.className = "protocol-item-details";

      var summary = document.createElement("summary");

      var timeSpan = document.createElement("span");
      timeSpan.className = "protocol-builder-item-time";
      timeSpan.textContent = timeEl ? timeEl.textContent : "";

      var removeBtn = buildRemoveButton(name, function () {
        removeEntry("card", id);
      });

      var main = document.createElement("div");
      main.className = "protocol-builder-item-main";
      main.appendChild(buildNameSpan(category, name));
      main.appendChild(timeSpan);
      main.appendChild(removeBtn);

      summary.appendChild(buildDragHandle());
      summary.appendChild(main);
      details.appendChild(summary);

      if (infoEl && infoEl.textContent.trim()) {
        var info = document.createElement("p");
        info.className = "protocol-builder-item-info";
        info.textContent = infoEl.textContent.trim();
        details.appendChild(info);
      }

      li.appendChild(details);
      return li;
    }

    function buildCustomRow(entry) {
      var li = document.createElement("li");
      li.className = "protocol-builder-item protocol-builder-item--custom";
      li.setAttribute("data-category", "misc");
      li.setAttribute("data-entry-kind", "custom");
      li.setAttribute("data-entry-id", entry.id);
      li.draggable = true;

      var hasInfo = !!(entry.info && entry.info.trim());

      // The name/time/remove controls live in a <summary> (expandable, when
      // there are extra details to show) or a plain row (when there aren't).
      var rowContainer;
      var details;
      if (hasInfo) {
        details = document.createElement("details");
        details.className = "protocol-item-details";
        rowContainer = document.createElement("summary");
        details.appendChild(rowContainer);

        var info = document.createElement("p");
        info.className = "protocol-builder-item-info";
        info.textContent = entry.info.trim();
        details.appendChild(info);
      } else {
        rowContainer = document.createElement("div");
        rowContainer.className = "protocol-builder-item-row";
      }

      var timeSpan = document.createElement("span");
      timeSpan.className = "protocol-builder-item-time";
      timeSpan.textContent = formatDuration(entry.seconds);

      var removeBtn = buildRemoveButton(entry.name, function () {
        removeEntry("custom", entry.id);
      });

      var main = document.createElement("div");
      main.className = "protocol-builder-item-main";
      main.appendChild(buildNameSpan("misc", entry.name));
      main.appendChild(timeSpan);
      main.appendChild(removeBtn);

      rowContainer.appendChild(buildDragHandle());
      rowContainer.appendChild(main);

      li.appendChild(hasInfo ? details : rowContainer);
      return li;
    }

    function render() {
      cards.forEach(function (card) {
        var id = card.getAttribute("data-id");
        var included = isCardIncluded(id);
        card.classList.toggle("is-selected", included);
        card.setAttribute("aria-pressed", included ? "true" : "false");
      });

      clearList();

      var totalSeconds = 0;

      order.forEach(function (entry) {
        if (entry.kind === "card") {
          var card = cardsById[entry.id];
          if (!card) return;
          var seconds = parseInt(card.getAttribute("data-seconds"), 10) || 0;
          totalSeconds += seconds;
          var category = card.getAttribute("data-category") || "";
          list.appendChild(buildSequenceRow(card, category, entry.id));
        } else if (entry.kind === "custom") {
          totalSeconds += entry.seconds || 0;
          list.appendChild(buildCustomRow(entry));
        }
      });

      if (empty) empty.style.display = order.length ? "none" : "";
      if (totalEl) totalEl.textContent = formatDuration(totalSeconds);
    }

    function toggleCard(card) {
      var id = card.getAttribute("data-id");
      if (isCardIncluded(id)) {
        removeEntry("card", id);
      } else {
        order.push({ kind: "card", id: id });
        saveOrder(order);
        render();
      }
    }

    cards.forEach(function (card) {
      card.addEventListener("click", function () {
        toggleCard(card);
      });
      card.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggleCard(card);
        }
      });
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        order = [];
        saveOrder(order);
        render();
      });
    }

    if (addBtn && nameInput) {
      addBtn.addEventListener("click", function () {
        var name = nameInput.value.trim();
        var totalItemSeconds = parseDuration(durationInput && durationInput.value);
        var info = infoInput ? infoInput.value.trim() : "";

        if (!name) {
          nameInput.focus();
          return;
        }
        if (totalItemSeconds <= 0) {
          if (durationInput) durationInput.focus();
          return;
        }

        customCounter += 1;
        order.push({
          kind: "custom",
          id: "custom-" + Date.now() + "-" + customCounter,
          name: name,
          seconds: totalItemSeconds,
          info: info
        });
        saveOrder(order);

        nameInput.value = "";
        if (durationInput) durationInput.value = "";
        if (infoInput) infoInput.value = "";
        nameInput.focus();

        render();
      });
    }

    // Drag-and-drop reordering of rows within "Your protocol" (delegated on
    // the <ol>, since rows are rebuilt on every render()).
    function syncOrderFromDom() {
      var byKey = {};
      order.forEach(function (entry) {
        byKey[entry.kind + ":" + entry.id] = entry;
      });
      var newOrder = [];
      Array.prototype.slice.call(list.querySelectorAll(".protocol-builder-item[data-entry-id]")).forEach(function (li) {
        var key = li.getAttribute("data-entry-kind") + ":" + li.getAttribute("data-entry-id");
        if (byKey[key]) newOrder.push(byKey[key]);
      });
      order = newOrder;
      saveOrder(order);
    }

    list.addEventListener("dragstart", function (event) {
      var li = event.target.closest && event.target.closest('.protocol-builder-item[draggable="true"]');
      if (!li) return;
      draggedLi = li;
      li.classList.add("is-dragging");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        try {
          event.dataTransfer.setData("text/plain", li.getAttribute("data-entry-id") || "");
        } catch (e) {
          /* ignore (some browsers restrict setData outside user gesture edge cases) */
        }
      }
    });

    list.addEventListener("dragover", function (event) {
      if (!draggedLi) return;
      event.preventDefault();
      var targetLi = event.target.closest && event.target.closest(".protocol-builder-item");
      if (!targetLi || targetLi === draggedLi) return;
      var rect = targetLi.getBoundingClientRect();
      var before = event.clientY - rect.top < rect.height / 2;
      if (before) {
        list.insertBefore(draggedLi, targetLi);
      } else {
        list.insertBefore(draggedLi, targetLi.nextSibling);
      }
    });

    list.addEventListener("drop", function (event) {
      event.preventDefault();
    });

    list.addEventListener("dragend", function () {
      if (!draggedLi) return;
      draggedLi.classList.remove("is-dragging");
      draggedLi = null;
      syncOrderFromDom();
    });

    render();
  }

  if (typeof document$ !== "undefined") {
    // MkDocs Material instant navigation
    document$.subscribe(init);
  } else {
    document.addEventListener("DOMContentLoaded", init);
  }
})();
