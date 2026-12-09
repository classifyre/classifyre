
# UpdateTenantWebhookDto


## Properties

Name | Type
------------ | -------------
`name` | string
`description` | string
`url` | string
`settings` | { [key: string]: any; }
`credentials` | { [key: string]: string; }
`workspaceIds` | Array&lt;string&gt;
`eventTypes` | Array&lt;string&gt;

## Example

```typescript
import type { UpdateTenantWebhookDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": SOAR intake,
  "description": null,
  "url": https://hooks.example.com/classifyre,
  "settings": null,
  "credentials": null,
  "workspaceIds": null,
  "eventTypes": null,
} satisfies UpdateTenantWebhookDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UpdateTenantWebhookDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


