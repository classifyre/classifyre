
# TenantWebhookAttemptDto


## Properties

Name | Type
------------ | -------------
`attempt` | number
`startedAt` | Date
`durationMs` | number
`url` | string
`requestHeaders` | object
`responseStatus` | number
`responseHeaders` | object
`responseBody` | string
`error` | string

## Example

```typescript
import type { TenantWebhookAttemptDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "attempt": null,
  "startedAt": null,
  "durationMs": null,
  "url": null,
  "requestHeaders": null,
  "responseStatus": null,
  "responseHeaders": null,
  "responseBody": null,
  "error": null,
} satisfies TenantWebhookAttemptDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookAttemptDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


