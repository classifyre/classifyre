
# TenantWebhookDestinationFieldDto


## Properties

Name | Type
------------ | -------------
`key` | string
`type` | [TenantWebhookFieldType](TenantWebhookFieldType.md)
`secret` | boolean
`required` | boolean
`maxLength` | number
`options` | Array&lt;string&gt;

## Example

```typescript
import type { TenantWebhookDestinationFieldDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "key": chatId,
  "type": null,
  "secret": null,
  "required": null,
  "maxLength": null,
  "options": ["en","de","es","it","fr","sv","pl"],
} satisfies TenantWebhookDestinationFieldDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookDestinationFieldDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


