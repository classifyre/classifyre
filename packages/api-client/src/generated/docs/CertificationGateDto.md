
# CertificationGateDto


## Properties

Name | Type
------------ | -------------
`passed` | boolean
`checks` | [Array&lt;CertificationGateCheckDto&gt;](CertificationGateCheckDto.md)

## Example

```typescript
import type { CertificationGateDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "passed": null,
  "checks": null,
} satisfies CertificationGateDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CertificationGateDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


