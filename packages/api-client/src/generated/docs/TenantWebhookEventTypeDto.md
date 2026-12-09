
# TenantWebhookEventTypeDto


## Properties

Name | Type
------------ | -------------
`type` | string
`category` | string
`description` | string
`viewCapability` | string
`subjectType` | string
`example` | object

## Example

```typescript
import type { TenantWebhookEventTypeDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "type": source.updated,
  "category": sources,
  "description": null,
  "viewCapability": source.view,
  "subjectType": source,
  "example": null,
} satisfies TenantWebhookEventTypeDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookEventTypeDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


