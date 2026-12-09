
# TenantWebhookHealthDto


## Properties

Name | Type
------------ | -------------
`succeeded24h` | number
`failed24h` | number
`succeeded7d` | number
`failed7d` | number
`pending` | number
`lastDeliveryAt` | Date

## Example

```typescript
import type { TenantWebhookHealthDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "succeeded24h": null,
  "failed24h": null,
  "succeeded7d": null,
  "failed7d": null,
  "pending": null,
  "lastDeliveryAt": null,
} satisfies TenantWebhookHealthDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookHealthDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


