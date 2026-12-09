
# CreateTenantWebhookDto


## Properties

Name | Type
------------ | -------------
`name` | string
`description` | string
`url` | string
`workspaceIds` | Array&lt;string&gt;
`eventTypes` | Array&lt;string&gt;
`enabled` | boolean

## Example

```typescript
import type { CreateTenantWebhookDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": SOAR intake,
  "description": Escalations to the SOC,
  "url": https://hooks.example.com/classifyre,
  "workspaceIds": null,
  "eventTypes": ["scan.failed","cases.*"],
  "enabled": null,
} satisfies CreateTenantWebhookDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CreateTenantWebhookDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


