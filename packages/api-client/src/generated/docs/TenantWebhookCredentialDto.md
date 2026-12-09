
# TenantWebhookCredentialDto


## Properties

Name | Type
------------ | -------------
`key` | string
`preview` | string

## Example

```typescript
import type { TenantWebhookCredentialDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "key": botToken,
  "preview": …x9Qa,
} satisfies TenantWebhookCredentialDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookCredentialDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


