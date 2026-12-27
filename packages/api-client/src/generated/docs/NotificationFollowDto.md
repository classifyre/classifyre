
# NotificationFollowDto


## Properties

Name | Type
------------ | -------------
`subjectType` | [FollowableType](FollowableType.md)
`subjectId` | string
`name` | string
`level` | [FollowLevel](FollowLevel.md)

## Example

```typescript
import type { NotificationFollowDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "subjectType": null,
  "subjectId": null,
  "name": null,
  "level": null,
} satisfies NotificationFollowDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as NotificationFollowDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


