// Ketaketi basket — small localStorage-based cart, progressive enhancement only.
// Every page's content is plain server-rendered HTML; this script just adds
// "add to basket" interactivity on top. Nothing here is required for a page
// to be readable or indexable.
(function () {
  "use strict";
  var CART_KEY = "ketaketi_cart";
  var FREE_SHIP_THRESHOLD = 3000;
  var SHIP_COST = 150;
  var ITEMS = {"yak": {"name": "The Yak Who Loved Momos", "price": 650, "bg": "#FFC53D", "initial": "📚", "catLabel": "Nepali Book", "ageLabel": "3–6"}, "tihar": {"name": "Tihar Lights", "price": 550, "bg": "#FF90C2", "initial": "📚", "catLabel": "Nepali Book", "ageLabel": "3–8"}, "panda": {"name": "Red Panda's Big Day", "price": 600, "bg": "#1FB6A6", "initial": "📚", "catLabel": "Nepali Book", "ageLabel": "0–5"}, "akshara": {"name": "My First Nepali Alphabet: क to ज्ञ", "price": 750, "bg": "#6BC5F2", "initial": "📚", "catLabel": "Nepali Learning", "ageLabel": "2–6"}, "grandma": {"name": "Dashain at Grandma's Village", "price": 580, "bg": "#FFC53D", "initial": "📚", "catLabel": "Nepali Book", "ageLabel": "4–9"}, "howwork": {"name": "How Does It Work? Machines Around Us", "price": 850, "bg": "#B79CED", "initial": "📚", "catLabel": "Learning Book", "ageLabel": "5–10"}, "space": {"name": "Stars Over Sagarmatha: A First Space Book", "price": 780, "bg": "#2E2A59", "initial": "📚", "catLabel": "Learning Book", "ageLabel": "4–9"}, "habits": {"name": "Little Steps: A Book of Good Habits", "price": 600, "bg": "#1FB6A6", "initial": "📚", "catLabel": "Learning Book", "ageLabel": "2–6"}, "colorwild": {"name": "Himalayan Wildlife Coloring Book", "price": 420, "bg": "#FF90C2", "initial": "📚", "catLabel": "Coloring Book", "ageLabel": "3–9"}, "colorfest": {"name": "My Festival Coloring Book", "price": 450, "bg": "#FFC53D", "initial": "📚", "catLabel": "Coloring Book", "ageLabel": "3–9"}, "blocks": {"name": "Nepali Alphabet Blocks", "price": 1450, "bg": "#1FB6A6", "initial": "क", "catLabel": "Nepali Learning", "ageLabel": "1–5"}, "numbers": {"name": "१ to १०० Counting Board", "price": 1250, "bg": "#FF90C2", "initial": "१", "catLabel": "Nepali Learning", "ageLabel": "3–7"}, "volcano": {"name": "Kitchen Volcano Lab", "price": 1850, "bg": "#FF6B5E", "initial": "🌋", "catLabel": "Science Kit", "ageLabel": "6–12"}, "circuit": {"name": "Snap Circuit Explorer Kit", "price": 3200, "bg": "#B79CED", "initial": "⚡", "catLabel": "STEM Kit", "ageLabel": "8–12"}, "robo": {"name": "Robo-Riveters Build Kit", "price": 3800, "bg": "#6BC5F2", "initial": "🤖", "catLabel": "STEM Kit", "ageLabel": "8–12"}, "busy": {"name": "Busy Board: Little Hands Edition", "price": 2400, "bg": "#FFC53D", "initial": "🔒", "catLabel": "Montessori", "ageLabel": "1–4"}, "mappuz": {"name": "Nepal Map Puzzle", "price": 1100, "bg": "#1FB6A6", "initial": "🗺", "catLabel": "Puzzle", "ageLabel": "4–9"}, "wildpuz": {"name": "Himalayan Wildlife Puzzle (100 pc)", "price": 950, "bg": "#FF90C2", "initial": "🐆", "catLabel": "Puzzle", "ageLabel": "6–12"}, "everest": {"name": "Everest Climber Action Figure", "price": 1350, "bg": "#6BC5F2", "initial": "🧗", "catLabel": "Action Figure", "ageLabel": "4–10"}, "rescue": {"name": "Jungle Rescue Team (set of 4)", "price": 1950, "bg": "#1FB6A6", "initial": "🦺", "catLabel": "Action Figure", "ageLabel": "4–10"}, "shakti": {"name": "Shakti the Snow Leopard Guardian", "price": 1550, "bg": "#B79CED", "initial": "🐆", "catLabel": "Action Figure", "ageLabel": "5–12"}, "bus": {"name": "Kathmandu City Bus", "price": 1150, "bg": "#FFC53D", "initial": "🚌", "catLabel": "Vehicle", "ageLabel": "2–6"}, "digger": {"name": "Construction Crew Set (3 vehicles)", "price": 2350, "bg": "#FF6B5E", "initial": "🚜", "catLabel": "Vehicle", "ageLabel": "3–8"}, "plane": {"name": "Mountain Flight Plane", "price": 1450, "bg": "#6BC5F2", "initial": "✈️", "catLabel": "Vehicle", "ageLabel": "3–8"}, "penny": {"name": "Penny the Plush Red Panda", "price": 850, "bg": "#FF6B5E", "initial": "🧸", "catLabel": "Fun Toy", "ageLabel": "0–6"}, "racer": {"name": "Rainbow Racer", "price": 780, "bg": "#6BC5F2", "initial": "🚗", "catLabel": "Fun Toy", "ageLabel": "3–6"}, "b-yak": {"name": "Yak & Momos Story Set", "price": 2200, "bg": "#FFC53D", "initial": "🎁", "catLabel": "Bundle", "ageLabel": "3–8"}, "b-tihar": {"name": "Festival Fun Box", "price": 1950, "bg": "#FF90C2", "initial": "🎁", "catLabel": "Bundle", "ageLabel": "3–8"}, "b-sci": {"name": "Little Scientist Set", "price": 2900, "bg": "#6BC5F2", "initial": "🎁", "catLabel": "Bundle", "ageLabel": "3–8"}, "box-subscription": {"name": "Ketaketi Box (monthly)", "price": 2499, "bg": "#B79CED", "initial": "🎁", "catLabel": "Subscription", "ageLabel": "0–12"}};

  function npr(n) {
    return "Rs. " + Math.round(n).toLocaleString("en-IN");
  }

  function readCart() {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  function writeCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateBadge();
  }

  function updateBadge() {
    var cart = readCart();
    var count = Object.keys(cart).reduce(function (n, id) { return n + cart[id]; }, 0);
    var badge = document.getElementById("basket-badge");
    if (!badge) return;
    if (count > 0) {
      badge.textContent = String(count);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  var toastTimer;
  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  window.addToCart = function (id, qty) {
    qty = qty || 1;
    var item = ITEMS[id];
    if (!item) return;
    var cart = readCart();
    cart[id] = (cart[id] || 0) + qty;
    writeCart(cart);
    toast("Added " + item.name + " to your basket");
  };

  window.setQty = function (id, qty) {
    var cart = readCart();
    if (qty <= 0) delete cart[id];
    else cart[id] = qty;
    writeCart(cart);
    renderCartPage();
  };

  function renderCartPage() {
    var root = document.getElementById("cart-root");
    if (!root) return;
    var cart = readCart();
    var ids = Object.keys(cart).filter(function (id) { return ITEMS[id]; });

    if (ids.length === 0) {
      root.innerHTML =
        '<div class="cart-empty">' +
        '<span class="cart-empty-icon">?</span>' +
        "<h2>Your basket is feeling light</h2>" +
        '<p class="page-lead" style="margin:0 0 26px">Nothing in here yet. The shelf is full of good ideas.</p>' +
        '<a href="/" class="btn btn-primary hov-btn">Browse the shelf</a>' +
        "</div>";
      return;
    }

    var subtotal = 0;
    var linesHtml = ids.map(function (id) {
      var item = ITEMS[id];
      var qty = cart[id];
      var total = item.price * qty;
      subtotal += total;
      return (
        '<div class="cart-line" data-id="' + id + '">' +
        '<span class="cart-line-icon" style="background:' + item.bg + '">' + item.initial + "</span>" +
        '<div class="cart-line-info"><div class="cart-line-name">' + item.name + '</div>' +
        '<div class="cart-line-meta">' + item.catLabel + " &middot; ages " + item.ageLabel + "</div></div>" +
        '<div class="qty-stepper">' +
        '<button type="button" onclick="setQty(\'' + id + "', " + (qty - 1) + ')">&minus;</button>' +
        '<span class="qty-val">' + qty + "</span>" +
        '<button type="button" onclick="setQty(\'' + id + "', " + (qty + 1) + ')">+</button>' +
        "</div>" +
        '<span class="cart-line-total">' + npr(total) + "</span>" +
        '<button type="button" class="cart-line-remove" onclick="setQty(\'' + id + "', 0)\">&#10005;</button>" +
        "</div>"
      );
    }).join("");

    var free = subtotal >= FREE_SHIP_THRESHOLD;
    var shipCost = free ? 0 : SHIP_COST;
    var shipLabel = free ? "Free!" : npr(shipCost);
    var shipPct = Math.min(100, Math.round((subtotal / FREE_SHIP_THRESHOLD) * 100));
    var shipHint = free
      ? "You unlocked free shipping!"
      : npr(FREE_SHIP_THRESHOLD - subtotal) + " away from free shipping";

    root.innerHTML =
      '<div class="cart-layout">' +
      '<div class="cart-lines">' + linesHtml + "</div>" +
      '<aside class="cart-summary">' +
      "<h2>Order summary</h2>" +
      '<div class="summary-row"><span>Subtotal</span><span>' + npr(subtotal) + "</span></div>" +
      '<div class="summary-row"><span>Shipping</span><span>' + shipLabel + "</span></div>" +
      '<div class="ship-bar"><div class="ship-bar-fill" style="width:' + shipPct + '%"></div></div>' +
      '<div class="ship-hint">' + shipHint + "</div>" +
      '<div class="summary-total"><span>Total</span><span>' + npr(subtotal + shipCost) + "</span></div>" +
      '<button type="button" id="checkout-btn" class="btn btn-primary hov-btn" style="width:100%">Checkout</button>' +
      '<p class="fine-print" style="text-align:center">All prices in NPR &middot; gift wrap included, always.</p>' +
      "</aside>" +
      "</div>";

    var checkoutBtn = document.getElementById("checkout-btn");
    if (checkoutBtn) {
      checkoutBtn.addEventListener("click", function () {
        alert("This is a demo storefront — checkout is not wired up yet. Contact us to order!");
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    updateBadge();
    renderCartPage();
  });
})();
