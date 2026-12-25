# Design

Set the widget's colors and where the contact button (the widget) sits. Set the values for every site in **Settings > Workspace > Design**, and override them in a site's **Design** tab.

Changes show immediately in the preview beside the form. They reach the real widget only when you select **Save**.

## Colors

- **Primary**: the color of the widget button, buttons, and the customer's own messages.
- **Pressed**: the color when a button is hovered or pressed.
- **Soft fill**: a light tint of the primary color, used for things like the background of a selected item.

Picking from **Color presets** sets all three at once.

**Text contrast** tells you whether text on the primary color is readable. If it falls short of 4.5:1 you see "below 4.5:1", so pick a darker color.

## Widget

- **Position**: **Bottom left** or **Bottom right**.
- **Offset**: how far from the edge of the screen, horizontally and vertically, in px. With the preview on, you can also drag the widget.

If it overlaps another button on your site (back to top, a cookie notice), increase the offset.

## Hide the widget and open from your own button

Turn **Show** off under **Widget** and the widget button no longer appears on your site. The position and offset rows disappear and **How to open** appears.

The widget opens only when your site's code calls `Quiry.open()`. Select the close button in the widget header or call `Quiry.close()`, and the widget disappears from the screen, leaving nothing behind.

```html
<button onclick="Quiry.open()">Contact us</button>
```

- To open with a first message in the input box, use `Quiry.open({ message: "..." })`. It is not sent automatically, and without it the widget opens as before. The length limit and rules are in [Install the widget](/docs/install).
- Select **Copy code** on the screen to copy this snippet.
- The preview on the right shows only the widget, without the widget button.
- No unread badge is drawn. If you need one, receive the count with `Quiry.onUnread` and show it on your own button.
- If your install code already uses the `data-launcher` attribute, that attribute takes priority over the console setting.

## Advanced

Open **Advanced: other colors, corners, fonts** to change the remaining colors such as text, lines, and backgrounds, plus corner radius and fonts. For most sites, changing the primary color is enough.

## Reset

**Reset to defaults** returns to quiry's original colors and position. The real widget does not change until you save.

Next: [New conversation](/docs/conversation).
