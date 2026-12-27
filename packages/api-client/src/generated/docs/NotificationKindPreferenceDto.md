
# NotificationKindPreferenceDto


## Properties

Name | Type
------------ | -------------
`kind` | [NotificationKind](NotificationKind.md)
`topic` | [NotificationTopic](NotificationTopic.md)
`needsAction` | boolean
`app` | boolean
`email` | boolean

## Example

```typescript
import type { NotificationKindPreferenceDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "topic": null,
  "needsAction": null,
  "app": null,
  "email": null,
} satisfies NotificationKindPreferenceDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as NotificationKindPreferenceDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


