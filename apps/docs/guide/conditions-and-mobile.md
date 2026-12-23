# Mobile styles and conditions

## Mobile styles

Enable **Customize on mobile** in a block's inspector to override its values on screens up to 480px wide. Switch the canvas to mobile to see the result.

| Override | Blocks |
|---|---|
| Padding | All |
| Font size | Heading, Text, Button, Menu |
| Alignment | Heading, Text, Image, Button, Menu, Social |

The export writes these values to a media query. Clients that ignore media queries show the desktop values.

## Display conditions

A row or block can be wrapped in code that your sending platform evaluates. Set **Code before** and **Code after** in the inspector, for example `{{#if vip}}` and `{{/if}}`. Offer ready-made conditions with `displayConditions`:

```vue
<EmailBuilder
  :display-conditions="[
    { name: 'VIP customers', before: '{% if customer.vip %}', after: '{% endif %}' },
  ]"
/>
```

The code is exported unescaped in the HTML and plain text, and the library does not evaluate or validate it. The preview and PNG export always show conditional content without the code.

## Sample data

Give a merge tag a `sample` to see realistic content in the preview. The **Sample data** button switches back to the raw variables. Samples never reach the export.

```ts
const mergeTags = [{ name: 'First name', value: 'first_name', sample: 'Ana' }]
```
