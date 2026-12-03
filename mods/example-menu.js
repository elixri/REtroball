/* EXAMPLE: a new button and a new menu inside the game (about 30 lines).
 * Adds a MY TEAM button to the hub that opens a full-screen roster list, drawn like the game's own
 * screens (same canvas glue and art skin as the lineup screen). Docs: mods/README.md. */
Jax.register({
  id: "example-menu",
  name: "EXAMPLE: MY TEAM",
  version: "1.0.0",
  description: "A MY TEAM button in the hub opens a roster screen: position, name, rating, condition.",
  init: function (api) {
    var menu = api.menu({
      id: "my-team",
      title: "MY TEAM",
      hint: "DONE OR ESC GOES BACK",
      render: function (body, a) {
        var players = a.game.players();
        if (!players.length) { body.appendChild(a.el("div", "", "START OR LOAD A GAME FIRST")); return; }
        var box = a.el("div"); box.className = "jax-box";
        players.forEach(function (p) {
          var cond = a.get(p, "condition"), out = typeof cond === "number" && cond < 0;
          var row = a.el("div"); row.className = "jax-row";
          row.appendChild(a.el("span", "width:calc(var(--u) * 40)", a.positionName(a.get(p, "position"))));
          var name = a.el("span", "", a.playerName(p)); name.className = "grow"; row.appendChild(name);
          row.appendChild(a.el("span", "width:calc(var(--u) * 50);text-align:right", "R " + a.get(p, "rating")));
          row.appendChild(a.el("span", "width:calc(var(--u) * 80);text-align:right;color:" + (out ? "#ff9f9f" : "#9fe3ff"),
            out ? "OUT" : ("C " + Math.round((cond || 0) * 100) + "%")));
          box.appendChild(row);
        });
        body.appendChild(box);
      }
    });
    api.button({ id: "my-team", label: "MY TEAM", onClick: function () { menu.open(); } });
    api.addSection({
      title: "EXAMPLE: MY TEAM",
      render: function (box, a) {
        box.appendChild(a.el("div", "font-size:8px;line-height:1.7;color:#cfe0ff",
          "The MY TEAM button sits on the right edge of the hub. Give a button pos: { x, y, w, h } in game pixels (960 x 540) to move it."));
      }
    });
  }
});
